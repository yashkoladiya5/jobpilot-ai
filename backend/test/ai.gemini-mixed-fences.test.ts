import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { extractJson, isTransientGeminiError } from "../src/services/ai/gemini.client";

describe("Gemini mixed-format response handling", () => {
  it("selects the first valid JSON fence among prose fences", () => {
    const text = [
      "Step 1:",
      "```bash",
      "npm run build",
      "```",
      "Step 2:",
      "```json",
      '{"summary":"done"}',
      "```",
    ].join("\n");
    assert.equal(extractJson(text), '{"summary":"done"}');
  });

  it("prefers fenced JSON over an earlier inline object", () => {
    const text = 'Note {"draft": 1}\n```json\n{"final": 2}\n```';
    assert.equal(extractJson(text), '{"final": 2}');
  });

  it("returns an empty string for a single empty fence", () => {
    assert.equal(extractJson("```json\n   \n```"), "");
  });

  it("classifies 5xx and 429 statuses only at token boundaries", () => {
    assert.equal(isTransientGeminiError("error 502 bad gateway"), true);
    assert.equal(isTransientGeminiError("error 599 unknown"), true);
    assert.equal(isTransientGeminiError("model 1500-config"), false);
    assert.equal(isTransientGeminiError("not a status: 4290"), false);
  });
});
