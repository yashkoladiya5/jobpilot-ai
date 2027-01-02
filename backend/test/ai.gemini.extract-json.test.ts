import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { extractJson, toRawResponseJson } from "../src/services/ai/gemini.client";

describe("extractJson", () => {
  it("prefers a fenced json code block", () => {
    const text = 'Here is the analysis:\n```json\n{"score": 85, "level": "Ready"}\n```\nHope this helps!';
    assert.equal(extractJson(text), '{"score": 85, "level": "Ready"}');
  });

  it("accepts an untagged code fence", () => {
    const text = '```\n{"matchScore": 92}\n```';
    assert.equal(extractJson(text), '{"matchScore": 92}');
  });

  it("uses the first fence when several are present", () => {
    const text = '```json\n{"first": 1}\n```\nthen\n```json\n{"second": 2}\n```';
    assert.equal(extractJson(text), '{"first": 1}');
  });

  it("skips non-JSON fences and returns the first parseable JSON block", () => {
    const text =
      'Plan:\n```sh\ncurl https://api.test\n```\nResult:\n```json\n{"score": 91}\n```';
    assert.equal(extractJson(text), '{"score": 91}');
  });

  it("falls back to prose JSON when every fence is non-JSON", () => {
    const text = '```text\nnot json\n```\nFinal: {"score": 77}';
    assert.equal(extractJson(text), '{"score": 77}');
  });

  it("keeps malformed fenced output rather than returning null", () => {
    const text = '```json\n{"score": \n```';
    assert.equal(extractJson(text), '{"score":');
  });

  it("falls back to the first balanced object when there is no fence", () => {
    const text = 'Sure! {"overallScore": 78, "strengths": ["clear"]} I hope that helps.';
    assert.equal(extractJson(text), '{"overallScore": 78, "strengths": ["clear"]}');
  });

  it("handles nested objects without grabbing trailing prose", () => {
    const text = '{"a": {"b": {"c": 1}}} trailing commentary';
    assert.equal(extractJson(text), '{"a": {"b": {"c": 1}}}');
  });

  it("keeps braces that live inside strings", () => {
    const text = 'prefix {"template": "use { } carefully", "n": 2} suffix';
    assert.equal(extractJson(text), '{"template": "use { } carefully", "n": 2}');
  });

  it("handles escaped quotes inside strings", () => {
    const text = '{"quote": "he said \\"hi\\" loudly"} end';
    assert.equal(extractJson(text), '{"quote": "he said \\"hi\\" loudly"}');
  });

  it("returns null when there is no JSON object", () => {
    assert.equal(extractJson("I am sorry, I cannot help with that."), null);
    assert.equal(extractJson(""), null);
  });

  it("returns null for an unbalanced object", () => {
    assert.equal(extractJson('{"unclosed": "value"'), null);
    assert.equal(extractJson('{"nested": {"still": "open"'), null);
  });

  it("ignores a top-level array without an object", () => {
    // The extractor keys on the first "{", so a bare array yields null.
    assert.equal(extractJson("[1, 2, 3]"), null);
  });
});

describe("toRawResponseJson", () => {
  it("wraps a raw response in the stored text shape", () => {
    assert.deepEqual(toRawResponseJson("raw model output"), { text: "raw model output" });
  });

  it("returns undefined for missing or empty responses", () => {
    assert.equal(toRawResponseJson(undefined), undefined);
    assert.equal(toRawResponseJson(""), undefined);
  });
});