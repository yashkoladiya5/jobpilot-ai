import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { JobAnalysisService } from "../src/services/ai/job-analysis.service";

describe("JobAnalysisService remote cue boundaries", () => {
  const service = new JobAnalysisService();

  it("detects remotely and remote-friendly without matching substrings", async () => {
    const result = await service.scoreRemoteFriendliness(
      "user-1",
      "You can work remotely on this remote-friendly async team.",
    );
    assert.ok(result.positiveSignalsFound.includes("remotely"));
    assert.ok(result.positiveSignalsFound.includes("remote"));
    assert.ok(result.positiveSignalsFound.includes("async"));
    assert.equal(result.score, 85);
    assert.equal(result.label, "remote-friendly");
  });

  it("does not match onsite/relocation inside longer words", async () => {
    const result = await service.scoreRemoteFriendliness(
      "user-1",
      "Our relocation plan is onsite-adjacent but not requested.",
    );
    assert.ok(result.officeRequirementsFound.includes("relocation"));
    assert.ok(result.officeRequirementsFound.includes("onsite"));

    const falsePositive = await service.scoreRemoteFriendliness(
      "user-1",
      "We love reallocations and on-site-free processes.",
    );
    assert.equal(falsePositive.officeRequirementsFound.includes("relocation"), false);
    // "on-site-free" matches the standalone "on-site" cue at a word boundary.
    assert.ok(falsePositive.officeRequirementsFound.includes("on-site"));
  });

  it("keeps negative-only stay office-based", async () => {
    const result = await service.scoreRemoteFriendliness(
      "user-1",
      "This is an in-office role requiring relocation.",
    );
    assert.equal(result.score, 0);
    assert.equal(result.label, "office-based");
    assert.ok(result.officeRequirementsFound.includes("in-office"));
  });
});
