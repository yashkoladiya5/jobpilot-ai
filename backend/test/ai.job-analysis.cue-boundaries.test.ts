import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { JobAnalysisService } from "../src/services/ai/job-analysis.service";

describe("JobAnalysisService cue boundaries", () => {
  const service = new JobAnalysisService();

  it("matches phrases only at word boundaries", async () => {
    const intern = await service.estimateSeniority(
      "user-1",
      "We are an international company with internal platforms.",
    );
    assert.equal(intern.matchedSignals.includes("intern"), false);

    const real = await service.estimateSeniority(
      "user-1",
      "This is an intern role open to students.",
    );
    assert.ok(real.matchedSignals.includes("intern"));
    assert.equal(real.estimatedLevel, "intern");
  });

  it("matches hyphenated and numeric year cues", async () => {
    const result = await service.estimateSeniority(
      "user-1",
      "Requires 3-5 years experience with entry-level and mid level tracks.",
    );
    assert.equal(result.highestYearsRequired, 5);
    assert.ok(result.matchedSignals.includes("3-5 years"));
    assert.ok(result.matchedSignals.includes("entry-level"));
    assert.ok(result.matchedSignals.includes("mid level"));
    assert.equal(result.estimatedLevel, "senior");
  });

  it("does not match lead inside unrelated words", async () => {
    const result = await service.estimateSeniority(
      "user-1",
      "You will own misleading dashboards and leaderboards.",
    );
    assert.equal(result.matchedSignals.includes("lead"), false);
  });
});
