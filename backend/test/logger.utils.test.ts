import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { sanitizeLogMeta } from "../src/utils/logger";

describe("Logger Sanitization Unit Tests", () => {
  it("redacts credential-bearing keys regardless of case", () => {
    const sanitized = sanitizeLogMeta({
      Password: "hunter2",
      accessToken: "abc.def.ghi",
      REFRESH_TOKEN: "refresh-value",
      api_key: "sk-live-123",
      Authorization: "Bearer secret",
      cookie: "session=123",
      passwd: "hunter2",
      userCredentials: { user: "ada", password: "x" },
      private_key: "-----BEGIN PRIVATE KEY-----",
    });

    assert.equal(sanitized.Password, "[redacted]");
    assert.equal(sanitized.accessToken, "[redacted]");
    assert.equal(sanitized.REFRESH_TOKEN, "[redacted]");
    assert.equal(sanitized.api_key, "[redacted]");
    assert.equal(sanitized.Authorization, "[redacted]");
    assert.equal(sanitized.cookie, "[redacted]");
    assert.equal(sanitized.passwd, "[redacted]");
    assert.equal(sanitized.userCredentials, "[redacted]");
    assert.equal(sanitized.private_key, "[redacted]");
  });

  it("keeps non-sensitive fields and recurses into nested objects", () => {
    const sanitized = sanitizeLogMeta({
      userId: "user-1",
      request: {
        method: "POST",
        headers: { authorization: "Bearer token", accept: "application/json" },
      },
    });

    assert.equal(sanitized.userId, "user-1");
    const request = sanitized.request as Record<string, unknown>;
    const headers = request.headers as Record<string, unknown>;
    assert.equal(request.method, "POST");
    assert.equal(headers.authorization, "[redacted]");
    assert.equal(headers.accept, "application/json");
  });

  it("sanitizes arrays element by element", () => {
    const sanitized = sanitizeLogMeta({
      attempts: [
        { token: "one", status: 401 },
        { token: "two", status: 200 },
      ],
    });
    const attempts = sanitized.attempts as Array<Record<string, unknown>>;
    assert.equal(attempts[0].token, "[redacted]");
    assert.equal(attempts[0].status, 401);
    assert.equal(attempts[1].token, "[redacted]");
  });

  it("serializes Date values and flattens Errors without leaking stacks", () => {
    const sanitized = sanitizeLogMeta({
      at: new Date("2026-01-02T03:04:05.000Z"),
      failure: new Error("boom"),
    });

    assert.equal(sanitized.at, "2026-01-02T03:04:05.000Z");
    assert.deepEqual(sanitized.failure, { name: "Error", message: "boom" });
  });

  it("truncates excessively deep structures instead of recursing forever", () => {
    let nested: Record<string, unknown> = { value: "leaf" };
    for (let i = 0; i < 10; i += 1) {
      nested = { child: nested };
    }

    const serialized = JSON.stringify(sanitizeLogMeta({ nested }));
    assert.ok(serialized.includes("[truncated]"));
  });
});

describe("Logger sanitization boundary branches", () => {
  it("preserves primitives, nulls, and mixed arrays element-by-element", () => {
    const sanitized = sanitizeLogMeta({
      nil: null,
      count: 3,
      ok: true,
      list: ["a", 2, null, false],
      nested: [new Date("2026-01-02T03:04:05.000Z"), new Error("boom")],
    });

    assert.equal(sanitized.nil, null);
    assert.equal(sanitized.count, 3);
    assert.equal(sanitized.ok, true);
    assert.deepEqual(sanitized.list, ["a", 2, null, false]);
    assert.deepEqual(sanitized.nested, [
      "2026-01-02T03:04:05.000Z",
      { name: "Error", message: "boom" },
    ]);
  });

  it("truncates exactly beyond the sixth nested level", () => {
    const chain = (levels: number) => {
      let value: Record<string, unknown> = { leaf: "kept" };
      for (let i = 0; i < levels; i += 1) {
        value = { child: value };
      }
      return value;
    };

    const atLimit = JSON.stringify(sanitizeLogMeta({ root: chain(4) }));
    assert.ok(atLimit.includes('"leaf":"kept"'));
    assert.ok(!atLimit.includes("[truncated]"));

    const beyondLimit = JSON.stringify(sanitizeLogMeta({ root: chain(5) }));
    assert.ok(beyondLimit.includes('"leaf":"[truncated]"'));
  });

  it("redacts non-string sensitive values and additional credential stems", () => {
    const sanitized = sanitizeLogMeta({
      passcode: 123456,
      nested: { myPrivateKey: { pem: "x" }, userOtp: [1, 2, 3], safe: "keep" },
    });
    assert.equal(sanitized.passcode, "[redacted]");
    const nested = sanitized.nested as Record<string, unknown>;
    assert.equal(nested.myPrivateKey, "[redacted]");
    assert.equal(nested.userOtp, "[redacted]");
    assert.equal(nested.safe, "keep");
  });
});
