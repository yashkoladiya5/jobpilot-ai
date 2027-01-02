import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  normalizeApiPrefix,
  parseBooleanEnv,
  parseCorsOrigins,
  parseTrustProxy,
} from "../src/config";

describe("Config environment parsers", () => {
  it("parseBooleanEnv accepts common truthy and falsy literals", () => {
    for (const value of ["true", "TRUE", "1", "yes", "on", " true "]) {
      assert.equal(parseBooleanEnv(value, false), true, value);
    }
    for (const value of ["false", "FALSE", "0", "no", "off", " false "]) {
      assert.equal(parseBooleanEnv(value, true), false, value);
    }
    for (const value of [undefined, "", "  ", "maybe"]) {
      assert.equal(parseBooleanEnv(value, true), true);
      assert.equal(parseBooleanEnv(value, false), false);
    }
  });

  it("normalizeApiPrefix forces a single leading slash and no trailing slash", () => {
    assert.equal(normalizeApiPrefix(undefined), "/api");
    assert.equal(normalizeApiPrefix("   "), "/api");
    assert.equal(normalizeApiPrefix("v1/"), "/v1");
    assert.equal(normalizeApiPrefix("///api///"), "/api");
    assert.equal(normalizeApiPrefix(" /api/v2 "), "/api/v2");
  });

  it("parseCorsOrigins always yields a non-empty allowlist", () => {
    assert.deepEqual(parseCorsOrigins(undefined), ["*"]);
    assert.deepEqual(parseCorsOrigins(" , , "), ["*"]);
    assert.deepEqual(
      parseCorsOrigins(" https://a.test ,https://b.test "),
      ["https://a.test", "https://b.test"],
    );
  });

  it("parseTrustProxy handles booleans, hop counts, and proxy strings", () => {
    assert.equal(parseTrustProxy(undefined), 1);
    assert.equal(parseTrustProxy(""), 1);
    assert.equal(parseTrustProxy("false"), false);
    assert.equal(parseTrustProxy("0"), false);
    assert.equal(parseTrustProxy("true"), true);
    assert.equal(parseTrustProxy("2"), 2);
    assert.equal(parseTrustProxy("  ", "loopback"), "loopback");
    assert.equal(parseTrustProxy("loopback"), "loopback");
    assert.equal(parseTrustProxy("999999999999999999999"), 1);
  });
});
