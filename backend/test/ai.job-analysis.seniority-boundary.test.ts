import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { JobAnalysisService } from "../src/services/ai/job-analysis.service";

describe("JobAnalysisService seniority boundary cases", () => {
  const service = new JobAnalysisService();

  it("still detects lead cues as standalone words", async () => {
    const result = await service.estimateSeniority(
      "user-1",
      "Lead the platform team and mentor engineers.",
    );
    assert.ok(result.matchedSignals.includes("lead"));
    assert.equal(result.estimatedLevel, "lead");
  });

  it("detects co-op and internship cues without matching intern inside words", async () => {
    const coop = await service.estimateSeniority(
      "user-1",
      "Co-op candidates welcome.",
    );
    assert.equal(coop.estimatedLevel, "intern");

    const internship = await service.estimateSeniority(
      "user-1",
      "Summer internship program for students.",
    );
    assert.equal(internship.estimatedLevel, "intern");
    assert.ok(internship.matchedSignals.includes("internship"));
  });

  it("prefers explicit year requirements over cue weighting", async () => {
    const result = await service.estimateSeniority(
      "user-1",
      "Junior-friendly team, but this role needs 6 years of experience.",
    );
    assert.equal(result.highestYearsRequired, 6);
    assert.equal(result.estimatedLevel, "senior");
  });
});
