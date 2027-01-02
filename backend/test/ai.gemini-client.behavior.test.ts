import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import {
  generateStructuredResponse,
  generateText,
} from "../src/services/ai/gemini.client";
import { geminiConfig } from "../src/services/ai/gemini.config";

interface GenerateContentResult {
  response: {
    text: () => string;
    promptFeedback?: { blockReason?: string };
  };
}

const sdk = require("@google/generative-ai") as {
  GoogleGenerativeAI: { prototype: Record<string, unknown> };
};
const originalGetModel = sdk.GoogleGenerativeAI.prototype.getGenerativeModel;

const originalConfig = {
  apiKey: geminiConfig.apiKey,
  retryDelayMs: geminiConfig.retryDelayMs,
  timeoutMs: geminiConfig.timeoutMs,
  maxRetries: geminiConfig.maxRetries,
};

let generateContent: (prompt: string) => Promise<GenerateContentResult>;

const installModel = () => {
  sdk.GoogleGenerativeAI.prototype.getGenerativeModel = () => ({
    generateContent: (prompt: string) => generateContent(prompt),
  });
};

const respond = (text: string, blockReason?: string): Promise<GenerateContentResult> =>
  Promise.resolve({
    response: {
      text: () => text,
      promptFeedback: blockReason ? { blockReason } : undefined,
    },
  });

afterEach(() => {
  sdk.GoogleGenerativeAI.prototype.getGenerativeModel = originalGetModel;
  geminiConfig.apiKey = originalConfig.apiKey;
  geminiConfig.retryDelayMs = originalConfig.retryDelayMs;
  geminiConfig.timeoutMs = originalConfig.timeoutMs;
  geminiConfig.maxRetries = originalConfig.maxRetries;
});

const setup = () => {
  geminiConfig.apiKey = "test-key";
  geminiConfig.retryDelayMs = 0;
  geminiConfig.timeoutMs = 500;
  geminiConfig.maxRetries = 2;
  installModel();
};

describe("Gemini client generateStructuredResponse runtime behavior", () => {
  it("parses and returns a successful structured payload", async () => {
    setup();
    let promptReceived = "";
    generateContent = async (prompt) => {
      promptReceived = prompt;
      return respond('{"score": 88}', undefined);
    };
    const schema = z.object({ score: z.number().min(0).max(100) });

    const result = await generateStructuredResponse("Analyze this", schema);

    assert.equal(promptReceived, "Analyze this");
    assert.equal(result.success, true);
    assert.deepEqual(result.data, { score: 88 });
    assert.equal(result.rawResponse, '{"score": 88}');
  });

  it("extracts the structured payload from the JSON fence after prose code", async () => {
    setup();
    generateContent = async () =>
      respond('Example:\n```sh\necho hi\n```\n```json\n{"score": 73}\n```');
    const schema = z.object({ score: z.number().min(0).max(100) });

    const result = await generateStructuredResponse("Analyze this", schema);

    assert.equal(result.success, true);
    assert.deepEqual(result.data, { score: 73 });
  });

  it("returns the block reason without retrying a blocked prompt", async () => {
    setup();
    let calls = 0;
    generateContent = async () => {
      calls += 1;
      return respond("", "SAFETY");
    };

    const result = await generateStructuredResponse("prompt", {
      parse: (data) => data,
    });

    assert.equal(calls, 1);
    assert.deepEqual(result, {
      success: false,
      error: "Gemini blocked the request (SAFETY)",
      rawResponse: "",
    });
  });

  it("retries an empty response and succeeds on the next attempt", async () => {
    setup();
    const texts = ["", '{"ok": true}'];
    generateContent = async () => respond(texts.shift() ?? "");

    const result = await generateStructuredResponse(
      "prompt",
      { parse: (data) => data },
      1,
    );

    assert.equal(texts.length, 0);
    assert.equal(result.success, true);
    assert.deepEqual(result.data, { ok: true });
  });

  it("reports retryable failures for empty, non-JSON and malformed responses", async () => {
    setup();
    const cases: Array<{ text: string; error: RegExp }> = [
      { text: "   ", error: /empty response/ },
      { text: "no json here", error: /No JSON found/ },
      { text: "{not valid json}", error: /malformed JSON/ },
    ];

    for (const item of cases) {
      generateContent = async () => respond(item.text);
      const result = await generateStructuredResponse(
        "prompt",
        { parse: (data) => data },
        0,
      );
      assert.equal(result.success, false);
      assert.match(result.error ?? "", item.error);
      assert.equal(result.rawResponse, item.text);
      assert.equal(result.retryable, true);
    }
  });

  it("does not retry schema validation failures and lists issue paths", async () => {
    setup();
    let calls = 0;
    generateContent = async () => {
      calls += 1;
      return respond('{"score": "high"}');
    };
    const schema = z.object({ score: z.number() });

    const result = await generateStructuredResponse("prompt", schema, 3);

    assert.equal(calls, 1);
    assert.equal(result.success, false);
    assert.match(result.error ?? "", /schema validation/);
    assert.match(result.error ?? "", /score/);
    assert.equal(result.rawResponse, undefined);
  });

  it("retries transient errors once and then succeeds", async () => {
    setup();
    let calls = 0;
    generateContent = async () => {
      calls += 1;
      if (calls === 1) throw new Error("socket hang up");
      return respond('{"ok": 1}');
    };

    const result = await generateStructuredResponse(
      "prompt",
      { parse: (data) => data },
      1,
    );

    assert.equal(calls, 2);
    assert.equal(result.success, true);
    assert.deepEqual(result.data, { ok: 1 });
  });

  it("returns immediately for permanent 4xx/auth errors", async () => {
    setup();
    let calls = 0;
    generateContent = async () => {
      calls += 1;
      throw new Error("API key not valid");
    };

    const result = await generateStructuredResponse(
      "prompt",
      { parse: (data) => data },
      3,
    );

    assert.equal(calls, 1);
    assert.equal(result.success, false);
    assert.equal(result.error, "API key not valid");
    assert.equal(result.retryable, false);
  });

  it("normalizes NaN and negative retry budgets and caps oversized ones", async () => {
    setup();
    let calls = 0;
    generateContent = async () => {
      calls += 1;
      throw new Error("503 Service Unavailable");
    };
    const schema = { parse: (data: unknown) => data };

    geminiConfig.maxRetries = 1;
    const fallback = await generateStructuredResponse("prompt", schema, Number.NaN);
    assert.equal(calls, 2);
    assert.equal(fallback.retryable, true);

    calls = 0;
    await generateStructuredResponse("prompt", schema, -4);
    assert.equal(calls, 1);

    calls = 0;
    await generateStructuredResponse("prompt", schema, 99);
    assert.equal(calls, 6);
  });

  it("truncates prompts above 120k code points with a marker", async () => {
    setup();
    let promptReceived = "";
    generateContent = async (prompt) => {
      promptReceived = prompt;
      return respond('{"ok": true}');
    };

    await generateStructuredResponse(
      "a".repeat(120_010),
      { parse: (data) => data },
    );

    assert.ok(promptReceived.endsWith("\n\n[Input truncated due to length]"));
    assert.equal(promptReceived.split("\n\n[Input truncated due to length]")[0], "a".repeat(120_000));
  });

  it("reports a timeout as a retryable failure", async () => {
    setup();
    geminiConfig.timeoutMs = 5;
    generateContent = () => new Promise<GenerateContentResult>(() => {});

    const result = await generateStructuredResponse(
      "prompt",
      { parse: (data) => data },
      0,
    );

    assert.equal(result.success, false);
    assert.match(result.error ?? "", /timed out after 5ms/);
    assert.equal(result.retryable, true);
  });
});

describe("Gemini client generateText runtime behavior", () => {
  it("returns plain text and skips timeouts when disabled", async () => {
    setup();
    geminiConfig.timeoutMs = 0;
    generateContent = async () => respond("plain model reply");

    const text = await generateText("hello");

    assert.equal(text, "plain model reply");
  });

  it("rejects when the request exceeds the configured timeout", async () => {
    setup();
    geminiConfig.timeoutMs = 5;
    generateContent = () => new Promise<GenerateContentResult>(() => {});

    await assert.rejects(
      () => generateText("hello"),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.match(error.message, /timed out after 5ms/);
        return true;
      },
    );
  });
});
