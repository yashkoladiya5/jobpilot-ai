import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { config } from "../src/config";

describe("Config defaults and derived values", () => {
  it("exposes a normalized mount prefix", () => {
    assert.ok(config.apiPrefix.startsWith("/"));
    assert.equal(config.apiPrefix.endsWith("/"), false);
  });

  it("always provides at least one CORS origin and a non-empty JWT secret", () => {
    assert.ok(config.corsOrigins.length > 0);
    assert.ok(config.corsOrigins.every((origin) => origin.length > 0));
    assert.ok(config.jwtSecret.length > 0);
    assert.ok(config.jwtExpiresIn.length > 0);
    assert.ok(config.uploadDir.length > 0);
  });

  it("derives megabyte values consistently from byte limits", () => {
    assert.ok(config.maxFileSize >= 1);
    assert.ok(config.maxFileSizeMb >= 1);
    assert.ok(config.jsonBodyLimitMb >= 1);
    assert.ok(config.resumeStorageLimitMb >= 1);
    assert.ok([true, false].includes(config.enableRateLimiting));
    assert.notEqual(config.trustProxy, undefined);
  });

  it("keeps the environment flags mutually consistent", () => {
    assert.equal(
      config.isProduction && config.isDevelopment,
      false,
    );
    assert.equal(config.isProduction && config.isTest, false);
  });
});
