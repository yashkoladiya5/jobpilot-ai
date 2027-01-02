import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { logger, logCaughtError } from "../src/utils/logger";

describe("Caught-error logging helper", () => {
  const captureErrorLog = async (run: () => void): Promise<unknown[][]> => {
    const calls: unknown[][] = [];
    const original = logger.error;
    (logger as unknown as { error: (...args: unknown[]) => void }).error = (
      ...args: unknown[]
    ) => {
      calls.push(args);
    };
    try {
      run();
    } finally {
      (logger as unknown as { error: (...args: unknown[]) => void }).error = original;
    }
    return calls;
  };

  it("logs Error instances with their stack and sanitized metadata", async () => {
    const calls = await captureErrorLog(() =>
      logCaughtError("Analyze resume", new Error("boom"), { password: "hunter2", jobId: "j1" })
    );
    assert.equal(calls.length, 1);
    assert.equal(calls[0][0], "Analyze resume: boom");
    const meta = calls[0][1] as Record<string, unknown>;
    assert.equal(meta.password, "[redacted]");
    assert.equal(meta.jobId, "j1");
    assert.equal(typeof meta.stack, "string");
  });

  it("logs non-Error throwables as strings", async () => {
    const calls = await captureErrorLog(() => logCaughtError("Upload", "plain failure"));
    assert.equal(calls.length, 1);
    assert.equal(calls[0][0], "Upload: plain failure");
    assert.equal(calls[0][1], undefined);
  });

  it("redacts credentials nested inside metadata", async () => {
    const calls = await captureErrorLog(() =>
      logCaughtError("Context", new Error("x"), {
        nested: { accessToken: "abc", safe: "kept" },
      })
    );
    const meta = calls[0][1] as Record<string, unknown>;
    const nested = meta.nested as Record<string, unknown>;
    assert.equal(nested.accessToken, "[redacted]");
    assert.equal(nested.safe, "kept");
  });

  it("redacts tokens embedded in the caught error message and stack", async () => {
    const error = new Error(
      "GET https://api.test/jobs?access_token=secret-token failed",
    );
    error.stack = `Error: request failed\n    at https://api.test?token=secret-token`;
    const calls = await captureErrorLog(() => logCaughtError("Fetch", error));

    assert.equal(
      calls[0][0],
      "Fetch: GET https://api.test/jobs?access_token=[redacted] failed",
    );
    const meta = calls[0][1] as Record<string, unknown>;
    assert.equal(String(meta.stack).includes("secret-token"), false);
    assert.ok(String(meta.stack).includes("token=[redacted]"));
  });

  it("redacts token-like text when a string throwable is logged", async () => {
    const calls = await captureErrorLog(() =>
      logCaughtError("Proxy", "upstream rejected Bearer eyJhbGciOiJ.eyJzdWIi.sig"),
    );
    assert.equal(
      calls[0][0],
      "Proxy: upstream rejected Bearer [redacted]",
    );
  });
});