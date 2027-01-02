import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { redactSensitiveText, sanitizeLogMeta } from "../src/utils/logger";

describe("Logger redaction and truncation edges", () => {
  it("keeps strings at the 2000-character boundary intact", () => {
    const exact = "x".repeat(2000);
    assert.equal(sanitizeLogMeta({ value: exact }).value, exact);
  });

  it("truncates oversized string values with a marker", () => {
    const oversized = "x".repeat(2001);
    const sanitized = sanitizeLogMeta({ value: oversized });
    assert.equal(typeof sanitized.value, "string");
    const value = sanitized.value as string;
    assert.ok(value.startsWith("x".repeat(2000)));
    assert.ok(value.endsWith("…[truncated]"));
    assert.ok(value.length < oversized.length + 20);
  });

  it("truncates oversized Error messages as well as plain strings", () => {
    const error = new Error("e".repeat(2500));
    const sanitized = sanitizeLogMeta({ failure: error });
    const failure = sanitized.failure as { name: string; message: string };

    assert.equal(failure.name, "Error");
    assert.equal(failure.message.startsWith("e".repeat(2000)), true);
    assert.equal(failure.message.endsWith("…[truncated]"), true);
    assert.ok(failure.message.length < 2500);
  });

  it("redacts sensitive stems in nested arrays and preserves safe values", () => {
    const sanitized = sanitizeLogMeta({
      events: [
        { otpCode: "123456", description: "login" },
        { jwt: "abc", sessionId: "sess_1", method: "POST" },
      ],
    });
    const events = sanitized.events as Array<Record<string, unknown>>;

    assert.equal(events[0].otpCode, "[redacted]");
    assert.equal(events[0].description, "login");
    assert.equal(events[1].jwt, "[redacted]");
    assert.equal(events[1].sessionId, "[redacted]");
    assert.equal(events[1].method, "POST");
  });

  it("masks bearer tokens and JWTs embedded in free-form strings", () => {
    const jwt = "eyJhbGciOiJIUzI1NiJ9.eyJ1c2VySWQiOiJ1MSJ9.signaturePart";
    const sanitized = sanitizeLogMeta({
      message: `Authorization: Bearer ${jwt}`,
      url: `https://api.test/jobs?token=abc123&page=2`,
    });

    assert.equal(sanitized.message, "Authorization: Bearer [redacted]");
    assert.equal(sanitized.url, "https://api.test/jobs?token=[redacted]&page=2");
    assert.equal(redactSensitiveText(jwt), "[redacted]");
  });

  it("redacts secrets inside nested Error messages cleaned by sanitizeLogMeta", () => {
    const sanitized = sanitizeLogMeta({
      failure: new Error("refresh failed for access_token=secret-value"),
    });
    const failure = sanitized.failure as { message: string };
    assert.equal(failure.message, "refresh failed for access_token=[redacted]");
  });
});
