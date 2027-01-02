import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { networkFailureFor, statusCodeFor } from "../src/utils/errorMapping";

describe("networkFailureFor", () => {
  it("recognizes a refused connection", () => {
    const failure = networkFailureFor(Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" }));
    assert.ok(failure);
    assert.equal(failure.code, "ECONNREFUSED");
    assert.match(failure.message, /unreachable/i);
  });

  it("recognizes every listed transient code", () => {
    for (const code of ["ECONNRESET", "ETIMEDOUT", "EHOSTUNREACH", "ENETUNREACH", "EAI_AGAIN"]) {
      assert.ok(networkFailureFor({ code }), `${code} should be recognized`);
    }
  });

  it("ignores unrelated system codes", () => {
    assert.equal(networkFailureFor({ code: "ENOENT" }), null);
  });

  it("ignores non-object and code-less errors", () => {
    assert.equal(networkFailureFor(new Error("boom")), null);
    assert.equal(networkFailureFor(null), null);
    assert.equal(networkFailureFor("ECONNREFUSED"), null);
    assert.equal(networkFailureFor({ code: 42 }), null);
  });

  it("maps every recognized network code to a retryable 503 status", () => {
    for (const code of ["ECONNRESET", "ETIMEDOUT", "EHOSTUNREACH", "ENETUNREACH", "EAI_AGAIN"]) {
      assert.equal(statusCodeFor({ code }), 503, code);
    }
    assert.equal(statusCodeFor({ code: "ENOENT" }), 500);
  });
});