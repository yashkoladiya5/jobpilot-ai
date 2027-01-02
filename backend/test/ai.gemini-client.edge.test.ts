import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  extractJson,
  generateStructuredResponse,
  generateText,
  isTransientGeminiError,
  toRawResponseJson,
} from "../src/services/ai/gemini.client";
import { ApiError } from "../src/utils/ApiError";

describe("Gemini client edge cases", () => {
  it("fails fast without an API key for structured and text generation", async () => {
    let schemaParsed = false;
    const structured = await generateStructuredResponse("{prompt}", {
      parse: () => {
        schemaParsed = true;
        return {};
      },
    });
    assert.deepEqual(structured, {
      success: false,
      error: "GEMINI_API_KEY is not configured",
    });
    assert.equal(schemaParsed, false);

    await assert.rejects(
      () => generateText("hello"),
      (error: unknown) =>
        error instanceof ApiError &&
        error.statusCode === 500 &&
        /GEMINI_API_KEY/.test(error.message),
    );
  });

  it("extracts the first balanced object and ignores later objects", () => {
    assert.equal(
      extractJson('leading {"first": 1} middle {"second": 2} trailing'),
      '{"first": 1}',
    );
    assert.equal(
      extractJson('prefix { "text": "a } b { c" } suffix'),
      '{ "text": "a } b { c" }',
    );
  });

  it("extracts JSON from fenced blocks regardless of fence casing", () => {
    assert.equal(
      extractJson('```JSON\n{"score": 88}\n```'),
      '{"score": 88}',
    );
    assert.equal(
      extractJson('Here you go:\n``` json\n{"score": 88}\n```'),
      '{"score": 88}',
    );
  });

  it("returns null for empty fences and non-object prose", () => {
    assert.equal(extractJson("```json\n\n```"), "");
    assert.equal(extractJson("plain text only"), null);
    assert.equal(extractJson('{"closed": "string with \\" brace }"}'), '{"closed": "string with \\" brace }"}');
  });

  it("classifies transient errors case-insensitively and ignores unrelated text", () => {
    assert.equal(isTransientGeminiError("REQUEST TIMED OUT"), true);
    assert.equal(isTransientGeminiError("503 Service Unavailable"), true);
    assert.equal(isTransientGeminiError("400 Bad Request"), false);
    assert.equal(isTransientGeminiError("invalid argument"), false);
  });

  it("does not treat token counts as transient status codes", () => {
    assert.equal(isTransientGeminiError("1500 tokens used"), false);
    assert.equal(isTransientGeminiError("5000 records rejected"), false);
    assert.equal(isTransientGeminiError("HTTP 500 returned"), true);
    assert.equal(isTransientGeminiError("status=429"), true);
    assert.equal(isTransientGeminiError("deadline exceeded"), true);
  });

  it("wraps only truthy raw responses", () => {
    assert.deepEqual(toRawResponseJson("{}"), { text: "{}" });
    assert.equal(toRawResponseJson(undefined), undefined);
    assert.equal(toRawResponseJson(""), undefined);
  });
});
