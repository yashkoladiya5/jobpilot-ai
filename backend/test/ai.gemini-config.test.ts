import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";

const ENV_KEYS = [
  "GEMINI_API_KEY",
  "GEMINI_MODEL",
  "GEMINI_MAX_INPUT_WORDS",
  "GEMINI_TEMPERATURE",
  "GEMINI_TOP_P",
  "GEMINI_TOP_K",
  "GEMINI_MAX_OUTPUT_TOKENS",
  "GEMINI_MAX_RETRIES",
  "GEMINI_RETRY_DELAY_MS",
  "GEMINI_TIMEOUT_MS",
] as const;

const savedEnv = new Map<string, string | undefined>();
for (const key of ENV_KEYS) savedEnv.set(key, process.env[key]);

const CONFIG_MODULE = require.resolve("../src/services/ai/gemini.config");

const loadConfig = (overrides: Partial<Record<(typeof ENV_KEYS)[number], string>>) => {
  for (const key of ENV_KEYS) delete process.env[key];
  for (const [key, value] of Object.entries(overrides)) {
    if (value !== undefined) process.env[key] = value;
  }
  delete require.cache[CONFIG_MODULE];
  const loaded = require(CONFIG_MODULE) as typeof import("../src/services/ai/gemini.config");
  return loaded;
};

afterEach(() => {
  for (const key of ENV_KEYS) {
    const value = savedEnv.get(key);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  delete require.cache[CONFIG_MODULE];
});

describe("Gemini config environment parsing", () => {
  it("uses defaults when environment values are absent", () => {
    const { geminiConfig, isGeminiConfigured } = loadConfig({});
    assert.equal(geminiConfig.apiKey, "");
    assert.equal(geminiConfig.model, "gemini-2.0-flash");
    assert.equal(geminiConfig.maxInputWords, 4000);
    assert.equal(geminiConfig.generationConfig.temperature, 0.2);
    assert.equal(geminiConfig.generationConfig.topP, 0.8);
    assert.equal(geminiConfig.generationConfig.topK, 40);
    assert.equal(geminiConfig.generationConfig.maxOutputTokens, 8192);
    assert.equal(geminiConfig.maxRetries, 2);
    assert.equal(geminiConfig.retryDelayMs, 1000);
    assert.equal(geminiConfig.timeoutMs, 30000);
    assert.equal(isGeminiConfigured(), false);
  });

  it("allows a zero retry budget but rejects negative or malformed budgets", () => {
    assert.equal(loadConfig({ GEMINI_MAX_RETRIES: "0" }).geminiConfig.maxRetries, 0);
    assert.equal(loadConfig({ GEMINI_MAX_RETRIES: "-1" }).geminiConfig.maxRetries, 2);
    assert.equal(loadConfig({ GEMINI_MAX_RETRIES: "2abc" }).geminiConfig.maxRetries, 2);
    assert.equal(loadConfig({ GEMINI_MAX_RETRIES: "4" }).geminiConfig.maxRetries, 4);
  });

  it("requires positive integers for other numeric settings", () => {
    const zero = loadConfig({
      GEMINI_MAX_INPUT_WORDS: "0",
      GEMINI_TOP_K: "0",
      GEMINI_MAX_OUTPUT_TOKENS: "0",
      GEMINI_RETRY_DELAY_MS: "0",
      GEMINI_TIMEOUT_MS: "0",
    }).geminiConfig;
    assert.equal(zero.maxInputWords, 4000);
    assert.equal(zero.generationConfig.topK, 40);
    assert.equal(zero.generationConfig.maxOutputTokens, 8192);
    assert.equal(zero.retryDelayMs, 1000);
    assert.equal(zero.timeoutMs, 30000);
  });

  it("parses float settings and falls back when they are out of range", () => {
    const tuned = loadConfig({
      GEMINI_TEMPERATURE: "1.5",
      GEMINI_TOP_P: "0.5",
    }).geminiConfig;
    assert.equal(tuned.generationConfig.temperature, 1.5);
    assert.equal(tuned.generationConfig.topP, 0.5);

    const invalid = loadConfig({
      GEMINI_TEMPERATURE: "2.1",
      GEMINI_TOP_P: "-0.1",
    }).geminiConfig;
    assert.equal(invalid.generationConfig.temperature, 0.2);
    assert.equal(invalid.generationConfig.topP, 0.8);

    const malformed = loadConfig({
      GEMINI_TEMPERATURE: "warm",
      GEMINI_TOP_P: "Infinity",
    }).geminiConfig;
    assert.equal(malformed.generationConfig.temperature, 0.2);
    assert.equal(malformed.generationConfig.topP, 0.8);
  });

  it("trims the API key and model and detects configured keys", () => {
    const configured = loadConfig({
      GEMINI_API_KEY: "  secret-key  ",
      GEMINI_MODEL: "  gemini-2.5-pro  ",
    });
    assert.equal(configured.geminiConfig.apiKey, "secret-key");
    assert.equal(configured.geminiConfig.model, "gemini-2.5-pro");
    assert.equal(configured.isGeminiConfigured(), true);

    const blank = loadConfig({ GEMINI_API_KEY: "   ", GEMINI_MODEL: "   " });
    assert.equal(blank.isGeminiConfigured(), false);
    assert.equal(blank.geminiConfig.model, "gemini-2.0-flash");
  });
});
