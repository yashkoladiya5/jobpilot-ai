import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";

const ENV_KEYS = [
  "NODE_ENV",
  "CORS_ORIGIN",
  "API_PREFIX",
  "ENABLE_RATE_LIMITING",
  "TRUST_PROXY",
  "JWT_SECRET",
  "JWT_EXPIRES_IN",
  "UPLOAD_DIR",
] as const;

const snapshot = Object.fromEntries(
  ENV_KEYS.map((key) => [key, process.env[key]]),
) as Record<(typeof ENV_KEYS)[number], string | undefined>;

const loadFreshConfig = () => {
  const resolved = require.resolve("../src/config");
  delete require.cache[resolved];
  const loaded = require("../src/config") as typeof import("../src/config");
  return loaded.config;
};

afterEach(() => {
  for (const key of ENV_KEYS) {
    const value = snapshot[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  delete require.cache[require.resolve("../src/config")];
});

describe("Config env normalization on load", () => {
  it("normalizes loose env values into safe runtime settings", () => {
    process.env.CORS_ORIGIN = " , ";
    process.env.API_PREFIX = " api/v1/ ";
    process.env.ENABLE_RATE_LIMITING = "off";
    process.env.TRUST_PROXY = "0";
    process.env.JWT_SECRET = "   ";
    process.env.JWT_EXPIRES_IN = "  ";
    process.env.UPLOAD_DIR = "  ";

    const config = loadFreshConfig();

    assert.deepEqual(config.corsOrigins, ["*"]);
    assert.equal(config.corsOrigin, "*");
    assert.equal(config.apiPrefix, "/api/v1");
    assert.equal(config.enableRateLimiting, false);
    assert.equal(config.trustProxy, false);
    assert.ok(config.jwtSecret.startsWith("your-super-secret"));
    assert.equal(config.jwtExpiresIn, "30d");
    assert.equal(config.uploadDir, "./uploads");
  });

  it("keeps explicit production settings intact", () => {
    process.env.NODE_ENV = "production";
    process.env.CORS_ORIGIN = "https://app.example.com,https://admin.example.com";
    process.env.API_PREFIX = "/v2";
    process.env.ENABLE_RATE_LIMITING = "yes";
    process.env.TRUST_PROXY = "loopback";
    process.env.JWT_SECRET = "  real-secret  ";

    const config = loadFreshConfig();

    assert.equal(config.isProduction, true);
    assert.deepEqual(config.corsOrigins, [
      "https://app.example.com",
      "https://admin.example.com",
    ]);
    assert.equal(config.corsOrigin, "https://app.example.com,https://admin.example.com");
    assert.equal(config.apiPrefix, "/v2");
    assert.equal(config.enableRateLimiting, true);
    assert.equal(config.trustProxy, "loopback");
    assert.equal(config.jwtSecret, "real-secret");
  });
});
