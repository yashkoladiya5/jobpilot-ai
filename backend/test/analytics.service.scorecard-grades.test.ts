import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { AnalyticsService } from "../src/services/analytics.service";

interface JobDelegate {
  findMany: (args: unknown) => Promise<unknown[]>;
}

interface UserDelegate {
  findUnique: (args: unknown) => Promise<unknown>;
}

const jobDelegate = prisma.jobApplication as unknown as JobDelegate;
const userDelegate = prisma.user as unknown as UserDelegate;
const originalFindMany = jobDelegate.findMany;
const originalUserFindUnique = userDelegate.findUnique;

afterEach(() => {
  jobDelegate.findMany = originalFindMany;
  userDelegate.findUnique = originalUserFindUnique;
});

const row = (status: string, documented = false) => ({
  status,
  salaryRange: documented ? "$120k" : null,
  jobUrl: null,
  notes: documented ? "Notes" : null,
});

describe("AnalyticsService.getApplicationHealthScorecard grade and advice branches", () => {
  const runWith = async (rows: Array<Record<string, unknown>>) => {
    userDelegate.findUnique = async () => ({ id: "user-1" });
    jobDelegate.findMany = async () => rows;
    return new AnalyticsService().getApplicationHealthScorecard("user-1");
  };

  it("labels a good score and calls out a low response rate for an otherwise solid pipeline", async () => {
    // 10 documented active rows, 1 interview -> 100% docs, 10% response,
    // 100% active -> 30 + 4 + 30 = 64, Good.
    const rows = [row("INTERVIEW", true), ...Array.from({ length: 9 }, () => row("APPLIED", true))];
    const result = await runWith(rows);

    assert.equal(result.healthScore, 64);
    assert.equal(result.healthGrade, "Good");
    assert.deepEqual(result.recommendations, [
      "Tailor resumes with the AI Match tool to lift your interview conversion.",
    ]);
  });

  it("labels a fair score when documentation and response rates are partial", async () => {
    // 5/10 documented, 4/10 interview-or-offer, 5/10 active ->
    // 15 + 16 + 15 = 46, Fair, with no recommendation thresholds crossed.
    const rows = [
      row("INTERVIEW", true),
      row("INTERVIEW", true),
      row("INTERVIEW", true),
      row("INTERVIEW", true),
      row("APPLIED", true),
      row("REJECTED"),
      row("REJECTED"),
      row("REJECTED"),
      row("REJECTED"),
      row("REJECTED"),
    ];
    const result = await runWith(rows);

    assert.equal(result.metrics.documentationCompleteness, 50);
    assert.equal(result.metrics.responseRatePercent, 40);
    assert.equal(result.metrics.activeApplicationSharePercent, 50);
    assert.equal(result.healthScore, 46);
    assert.equal(result.healthGrade, "Fair");
    assert.match(result.recommendations[0], /great standing/);
  });
});
