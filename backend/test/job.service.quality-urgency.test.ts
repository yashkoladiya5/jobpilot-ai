import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { JobService } from "../src/services/job.service";
import { ApiError } from "../src/utils/ApiError";
import { MS_PER_DAY } from "../src/utils/dates";

interface JobDelegate {
  findFirst: (args: unknown) => Promise<unknown>;
  findUnique: (args: unknown) => Promise<unknown>;
  count: (args: unknown) => Promise<number>;
}

const delegate = prisma.jobApplication as unknown as JobDelegate;
const originalFindFirst = delegate.findFirst;
const originalFindUnique = delegate.findUnique;
const originalCount = delegate.count;

afterEach(() => {
  delegate.findFirst = originalFindFirst;
  delegate.findUnique = originalFindUnique;
  delegate.count = originalCount;
});

const ownedJob = (overrides: Record<string, unknown> = {}) => ({
  id: "job-1",
  userId: "user-1",
  companyName: "Acme",
  role: "Engineer",
  status: "APPLIED",
  salaryRange: null,
  location: "Remote",
  notes: "",
  resumeId: null,
  updatedAt: new Date(),
  createdAt: new Date(),
  ...overrides,
});

const expectApiError = async (
  run: () => Promise<unknown>,
  statusCode: number,
): Promise<void> => {
  await assert.rejects(run, (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.statusCode, statusCode);
    return true;
  });
};

describe("JobService.evaluateApplicationQuality", () => {
  it("rewards a complete, followed-up application", async () => {
    delegate.findUnique = async () =>
      ownedJob({
        resumeId: "res-1",
        coverLetters: [{ id: "cl-1" }],
        notes: "follow up with the recruiter next week",
      });

    const service = new JobService();
    const result = await service.evaluateApplicationQuality("user-1", "job-1");

    // 50 base + 20 resume + 15 cover letter + 15 follow-up = 100.
    assert.equal(result.qualityScore, 100);
    assert.equal(result.rating, "Excellent");
    assert.deepEqual(result.factors, [
      "+ Tailored Resume Included",
      "+ Cover Letter Included",
      "+ Followed up appropriately",
    ]);
  });

  it("flags missing materials and undocumented follow-ups", async () => {
    delegate.findUnique = async () =>
      ownedJob({ status: "INTERVIEW", resumeId: null, coverLetters: [], notes: "" });

    const service = new JobService();
    const result = await service.evaluateApplicationQuality("user-1", "job-1");

    assert.equal(result.qualityScore, 50);
    assert.equal(result.rating, "Needs Improvement");
    assert.deepEqual(result.factors, [
      "- Missing linked resume",
      "- No documented follow-up after initial application",
    ]);
  });

  it("omits the follow-up penalty for a freshly applied job", async () => {
    delegate.findUnique = async () =>
      ownedJob({
        status: "APPLIED",
        resumeId: "res-1",
        coverLetters: [{ id: "cl-1" }],
        notes: "",
      });

    const service = new JobService();
    const result = await service.evaluateApplicationQuality("user-1", "job-1");

    // 50 + 20 + 15 = 85; APPLIED status gets no follow-up penalty.
    assert.equal(result.qualityScore, 85);
    assert.equal(result.rating, "Excellent");
    assert.deepEqual(result.factors, [
      "+ Tailored Resume Included",
      "+ Cover Letter Included",
    ]);
  });

  it("returns 404 for a foreign application", async () => {
    delegate.findUnique = async () => null;
    const service = new JobService();
    await expectApiError(
      () => service.evaluateApplicationQuality("user-1", "job-1"),
      404,
    );
  });
});

describe("JobService.checkApplicationUrgency", () => {
  const mockJob = (overrides: Record<string, unknown>) => {
    delegate.findUnique = async () => ownedJob(overrides);
  };

  it("rates offers as critical and stale interviews as high", async () => {
    const service = new JobService();

    mockJob({ status: "OFFER" });
    const offer = await service.checkApplicationUrgency("user-1", "job-1");
    assert.equal(offer.urgencyLevel, "Critical");
    assert.match(offer.recommendedAction, /Review and respond to the offer/);

    mockJob({
      status: "INTERVIEW",
      updatedAt: new Date(Date.now() - 5 * MS_PER_DAY),
    });
    const interview = await service.checkApplicationUrgency("user-1", "job-1");
    assert.equal(interview.urgencyLevel, "High");
    assert.match(interview.recommendedAction, /thank-you note/);
  });

  it("rates stale applications as medium and rejected as none", async () => {
    const service = new JobService();

    mockJob({
      status: "APPLIED",
      updatedAt: new Date(Date.now() - 12 * MS_PER_DAY),
    });
    const applied = await service.checkApplicationUrgency("user-1", "job-1");
    assert.equal(applied.urgencyLevel, "Medium");
    assert.match(applied.recommendedAction, /Follow up on your initial application/);
    assert.ok(applied.daysSinceLastInteraction >= 12);

    mockJob({ status: "REJECTED" });
    const rejected = await service.checkApplicationUrgency("user-1", "job-1");
    assert.equal(rejected.urgencyLevel, "None");
    assert.match(rejected.recommendedAction, /No further action needed/);
  });

  it("keeps a fresh application low urgency", async () => {
    mockJob({ status: "APPLIED", updatedAt: new Date(Date.now() - 2 * MS_PER_DAY) });

    const service = new JobService();
    const result = await service.checkApplicationUrgency("user-1", "job-1");

    assert.equal(result.urgencyLevel, "Low");
    assert.equal(result.recommendedAction, "Wait for a response.");
  });

  it("returns 404 for a foreign application", async () => {
    delegate.findUnique = async () => null;
    const service = new JobService();
    await expectApiError(
      () => service.checkApplicationUrgency("user-1", "job-1"),
      404,
    );
  });
});

describe("JobService.estimateCommuteTime", () => {
  it("detects remote roles without a commute", async () => {
    delegate.findFirst = async () => ownedJob({ location: null });

    const service = new JobService();
    const remote = await service.estimateCommuteTime("user-1", "job-1");
    assert.equal(remote.isRemote, true);
    assert.equal(remote.estimatedCommuteMinutes, 0);
    assert.equal(remote.location, "Unknown");
    assert.match(remote.message, /remote role/);

    delegate.findFirst = async () => ownedJob({ location: "Remote, US" });
    const remoteText = await service.estimateCommuteTime("user-1", "job-1");
    assert.equal(remoteText.isRemote, true);
  });

  it("picks public transit for transit cities and driving elsewhere", async () => {
    const service = new JobService();

    delegate.findFirst = async () => ownedJob({ location: "New York, NY" });
    const ny = await service.estimateCommuteTime("user-1", "job-1");
    assert.equal(ny.isRemote, false);
    assert.equal(ny.primaryMode, "Public Transit");
    assert.ok(ny.estimatedDistanceMiles >= 5 && ny.estimatedDistanceMiles <= 24);
    assert.ok(ny.estimatedCommuteMinutes >= 7 && ny.estimatedCommuteMinutes <= 50);

    delegate.findFirst = async () => ownedJob({ location: "Austin, TX" });
    const austin = await service.estimateCommuteTime("user-1", "job-1");
    assert.equal(austin.primaryMode, "Driving");
    assert.match(austin.message, /minutes each way via Driving/);
  });
});

describe("JobService.checkApplicationActivity", () => {
  it("classifies the weekly application pace", async () => {
    const service = new JobService();

    delegate.count = async () => 20;
    const high = await service.checkApplicationActivity("user-1");
    assert.equal(high.activityLevel, "High");
    assert.equal(high.applicationsLast7Days, 20);
    assert.match(high.advice, /tailoring your resumes/);

    delegate.count = async () => 7;
    const medium = await service.checkApplicationActivity("user-1");
    assert.equal(medium.activityLevel, "Medium");
    assert.match(medium.advice, /Good steady pace/);

    delegate.count = async () => 2;
    const low = await service.checkApplicationActivity("user-1");
    assert.equal(low.activityLevel, "Low");
    assert.match(low.advice, /5-10 jobs per week/);
  });
});

describe("JobService.checkSalaryCompetitiveness", () => {
  const mockApplication = () => {
    delegate.findUnique = async () =>
      ownedJob({ role: "Engineer", location: "Austin, TX" });
  };

  it("derives a deterministic market band and verdict", async () => {
    mockApplication();
    const service = new JobService();

    const atMedian = await service.checkSalaryCompetitiveness(
      "user-1",
      "job-1",
      0, // replaced below; first call validates the shape
    ).catch(() => null);
    assert.equal(atMedian, null); // 0 is rejected before the band lookup

    const baseline = await service.checkSalaryCompetitiveness("user-1", "job-1", 90000);
    const { marketMedian, marketBand } = baseline;

    assert.ok(marketMedian >= 60000 && marketMedian < 120000);
    assert.equal(marketBand.low, Math.round(marketMedian * 0.85));
    assert.equal(marketBand.high, Math.round(marketMedian * 1.15));

    // The same application always reports the same benchmark.
    const repeated = await service.checkSalaryCompetitiveness("user-1", "job-1", 90000);
    assert.equal(repeated.marketMedian, marketMedian);

    const below = await service.checkSalaryCompetitiveness(
      "user-1",
      "job-1",
      marketBand.low - 1,
    );
    assert.equal(below.verdict, "below-market");
    assert.match(below.message, /under the mock market median/);

    const above = await service.checkSalaryCompetitiveness(
      "user-1",
      "job-1",
      marketBand.high + 1,
    );
    assert.equal(above.verdict, "above-market");
    assert.match(above.message, /over the mock market median/);

    const atMarket = await service.checkSalaryCompetitiveness(
      "user-1",
      "job-1",
      marketMedian,
    );
    assert.equal(atMarket.verdict, "at-market");
    assert.equal(atMarket.gapPercent, 0);
    assert.match(atMarket.message, /within the typical market band/);
  });

  it("rejects invalid offers and foreign applications", async () => {
    mockApplication();
    const service = new JobService();

    for (const bad of [0, -5, Number.POSITIVE_INFINITY, Number.NaN, "90000"]) {
      await expectApiError(
        () => service.checkSalaryCompetitiveness("user-1", "job-1", bad as unknown as number),
        400,
      );
    }

    delegate.findUnique = async () => null;
    await expectApiError(
      () => service.checkSalaryCompetitiveness("user-1", "job-1", 90000),
      404,
    );
  });
});

describe("JobService.estimateListingExpiry", () => {
  const mockApplication = (overrides: Record<string, unknown>) => {
    delegate.findUnique = async () =>
      ownedJob({
        appliedDate: new Date(Date.now() - 10 * MS_PER_DAY),
        status: "APPLIED",
        ...overrides,
      });
  };

  it("flags likely-expired listings with high silence risk", async () => {
    mockApplication({ appliedDate: new Date(Date.now() - 40 * MS_PER_DAY) });

    const service = new JobService();
    const result = await service.estimateListingExpiry("user-1", "job-1");

    assert.ok(result.daysSinceApplied >= 40);
    assert.equal(result.likelyExpired, true);
    assert.equal(result.silenceRisk, "high");
    assert.match(result.recommendation, /Listing has likely closed/);
  });

  it("recommends a follow-up inside the high-risk silence window", async () => {
    mockApplication({ appliedDate: new Date(Date.now() - 25 * MS_PER_DAY) });

    const service = new JobService();
    const result = await service.estimateListingExpiry("user-1", "job-1");

    assert.equal(result.likelyExpired, false);
    assert.equal(result.silenceRisk, "high");
    assert.match(result.recommendation, /Send a follow-up/);
  });

  it("treats terminal statuses as final regardless of age", async () => {
    mockApplication({
      status: "REJECTED",
      appliedDate: new Date(Date.now() - 40 * MS_PER_DAY),
    });

    const service = new JobService();
    const result = await service.estimateListingExpiry("user-1", "job-1");

    assert.equal(result.likelyExpired, false);
    assert.match(result.recommendation, /final state/);
  });

  it("keeps silence risk low for old terminal applications", async () => {
    const service = new JobService();
    for (const status of ["REJECTED", "OFFER", "WITHDRAWN"]) {
      mockApplication({
        status,
        appliedDate: new Date(Date.now() - 45 * MS_PER_DAY),
      });
      const result = await service.estimateListingExpiry("user-1", "job-1");
      assert.equal(result.silenceRisk, "low", `${status} should have low silence risk`);
      assert.equal(result.likelyExpired, false);
    }
  });

  it("reports medium silence risk between two and three weeks", async () => {
    mockApplication({ appliedDate: new Date(Date.now() - 17 * MS_PER_DAY) });

    const service = new JobService();
    const result = await service.estimateListingExpiry("user-1", "job-1");

    assert.equal(result.likelyExpired, false);
    assert.equal(result.silenceRisk, "medium");
    assert.match(result.recommendation, /hold tight/);
  });

  it("keeps fresh applications in the hold-tight window", async () => {
    mockApplication({ appliedDate: new Date(Date.now() - 5 * MS_PER_DAY) });

    const service = new JobService();
    const result = await service.estimateListingExpiry("user-1", "job-1");

    assert.equal(result.silenceRisk, "low");
    assert.equal(result.likelyExpired, false);
    assert.match(result.recommendation, /hold tight/);
  });

  it("returns 404 for a foreign application", async () => {
    delegate.findUnique = async () => null;
    const service = new JobService();
    await expectApiError(
      () => service.estimateListingExpiry("user-1", "job-1"),
      404,
    );
  });
});