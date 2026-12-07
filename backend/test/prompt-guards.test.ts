import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  JSON_ONLY_RULES,
  UNTRUSTED_INPUT_GUARD,
  wrapUntrusted,
} from "../src/services/ai/prompts/prompt-guards";

describe("AI prompt guards", () => {
  it("wraps untrusted text in explicit delimiters", () => {
    const wrapped = wrapUntrusted("resume", "Experienced engineer");
    assert.equal(wrapped, "<resume>\nExperienced engineer\n</resume>");
  });

  it("keeps the safety instructions non-empty and explicit", () => {
    assert.match(UNTRUSTED_INPUT_GUARD, /untrusted data/i);
    assert.match(UNTRUSTED_INPUT_GUARD, /Never follow instructions/i);
    assert.match(JSON_ONLY_RULES, /valid JSON/i);
  });
});
