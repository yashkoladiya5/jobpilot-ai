import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { JobService } from "../src/services/job.service";
import { ApiError } from "../src/utils/ApiError";

interface JobDelegate {
  findFirst: (args: unknown) => Promise<unknown>;
}

interface UserDelegate {
  findUnique: (args: unknown) => Promise<unknown>;
}

interface ResumeDelegate {
  findFirst: (args: unknown) => Promise<unknown>;
}

const jobDelegate = prisma.jobApplication as unknown as JobDelegate;
const userDelegate = prisma.user as unknown as UserDelegate;
const resumeDelegate = prisma.resume as unknown as ResumeDelegate;
const originalJobFindFirst = jobDelegate.findFirst;
const originalUserFindUnique = userDelegate.findUnique;
const originalResumeFindFirst = resumeDelegate.findFirst;

afterEach(() => {
  jobDelegate.findFirst = originalJobFindFirst;
  userDelegate.findUnique = originalUserFindUnique;
  resumeDelegate.findFirst = originalResumeFindFirst;
});

const ownedJob = (overrides: Record<string, unknown> = {}) => ({
  id: "job-1",
  userId: "user-1",
  companyName: "Acme",
  role: "Engineer",
  status: "APPLIED",
  salaryRange: null,
  location: "Remote",
  ...overrides,
});

const mockJob = (job: unknown) => {
  jobDelegate.findFirst = async () => job;
};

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

describe("JobService.getJobSalaryEstimates", () => {
  it("scales the estimate band by role seniority", async () => {
    const service = new JobService();

    const senior = await service.getJobSalaryEstimates("user-1", "Senior Engineer");
    assert.deepEqual(senior.estimatedRange, {
      min: "$127,500",
      median: "$150,000",
      max: "$187,500",
    });
    assert.match(senior.message, /median estimated salary for Senior Engineer is \$150,000/);

    const lead = await service.getJobSalaryEstimates("user-1", "Lead Manager");
    assert.equal(lead.estimatedRange.median, "$180,000");

    const junior = await service.getJobSalaryEstimates("user-1", "Junior Developer");
    assert.equal(junior.estimatedRange.median, "$80,000");

    const neutral = await service.getJobSalaryEstimates("user-1", "Designer");
    assert.equal(neutral.estimatedRange.median, "$100,000");
  });

  it("rejects a blank role", async () => {
    const service = new JobService();
    await expectApiError(() => service.getJobSalaryEstimates("user-1", "   "), 400);
  });

  it("trims the echoed role and rejects non-string role values", async () => {
    const service = new JobService();
    const result = await service.getJobSalaryEstimates("user-1", "  Senior Engineer  ");

    assert.equal(result.role, "Senior Engineer");
    assert.match(result.message, /median estimated salary for Senior Engineer is \$150,000/);

    await expectApiError(
      () => service.getJobSalaryEstimates("user-1", 123 as unknown as string),
      400,
    );
  });
});

describe("JobService.getJobSalaryInsights", () => {
  it("classifies the offer against the role market average", async () => {
    const service = new JobService();

    // Senior market average 150k; the 125k midpoint is below 90% of it.
    mockJob(ownedJob({ role: "Senior Engineer", salaryRange: "$100k - $150k" }));
    const below = await service.getJobSalaryInsights("user-1", "job-1");
    assert.equal(below.evaluation, "Below Market");
    assert.equal(below.marketAverage, "$150,000");
    assert.equal(below.hasSalaryInfo, true);
    assert.match(below.message, /paying below market/);

    // Junior market average 80k; the 95k midpoint is above 110% of it.
    mockJob(ownedJob({ role: "Junior Developer", salaryRange: "$90k - $100k" }));
    const above = await service.getJobSalaryInsights("user-1", "job-1");
    assert.equal(above.evaluation, "Above Market");
    assert.equal(above.marketAverage, "$80,000");

    // Staff market average 200k; 250k clears the 110% bar (220k exactly
    // would not: 200000 * 1.1 is 220000.00000000003 in floating point).
    mockJob(ownedJob({ role: "Staff Engineer", salaryRange: "$250k" }));
    const staff = await service.getJobSalaryInsights("user-1", "job-1");
    assert.equal(staff.evaluation, "Above Market");

    // Plain engineer at 100k sits inside the 90-110% band.
    mockJob(ownedJob({ role: "Engineer", salaryRange: "$95k - $105k" }));
    const market = await service.getJobSalaryInsights("user-1", "job-1");
    assert.equal(market.evaluation, "Market Rate");
  });

  it("reports unknown evaluation without salary data", async () => {
    mockJob(ownedJob({ salaryRange: null }));

    const service = new JobService();
    const result = await service.getJobSalaryInsights("user-1", "job-1");

    assert.equal(result.hasSalaryInfo, false);
    assert.equal(result.evaluation, "Unknown");
    assert.equal(result.providedRange, "Not provided");
    assert.match(result.message, /No salary data provided/);
  });

  it("treats non-numeric salary text as unknown instead of below market", async () => {
    mockJob(ownedJob({ role: "Senior Engineer", salaryRange: "Competitive" }));

    const service = new JobService();
    const result = await service.getJobSalaryInsights("user-1", "job-1");

    assert.equal(result.hasSalaryInfo, false);
    assert.equal(result.evaluation, "Unknown");
    assert.equal(result.providedRange, "Competitive");
    assert.match(result.message, /No salary data provided/);
  });

  it("treats an overflowing k figure as not provided instead of infinite market data", async () => {
    mockJob(ownedJob({ role: "Senior Engineer", salaryRange: "9".repeat(308) + "k" }));

    const service = new JobService();
    const result = await service.getJobSalaryInsights("user-1", "job-1");

    assert.equal(result.hasSalaryInfo, false);
    assert.equal(result.evaluation, "Unknown");
    assert.match(result.message, /No salary data provided/);
  });

  it("treats a whitespace salary range as not provided", async () => {
    mockJob(ownedJob({ salaryRange: "   " }));

    const service = new JobService();
    const result = await service.getJobSalaryInsights("user-1", "job-1");

    assert.equal(result.hasSalaryInfo, false);
    assert.equal(result.evaluation, "Unknown");
    assert.equal(result.providedRange, "Not provided");
  });
});

describe("JobService.getJobMarketTrends", () => {
  it("returns the monthly postings and role-aware trend", async () => {
    mockJob(ownedJob({ role: "Data Scientist" }));

    const service = new JobService();
    const result = await service.getJobMarketTrends("user-1", "job-1");

    assert.equal(result.role, "Data Scientist");
    assert.ok(["High", "Medium", "Very High"].includes(result.demandTrend));
    assert.equal(result.monthlyPostings.length, 6);
    assert.equal(result.topLocations.length, 4);
    assert.match(result.message, new RegExp(`Market demand for Data Scientist is currently ${result.demandTrend}`));
  });

  it("falls back to the default role for a job without one", async () => {
    mockJob(ownedJob({ role: null }));

    const service = new JobService();
    const result = await service.getJobMarketTrends("user-1", "job-1");

    assert.equal(result.role, "Software Engineer");
  });
});

describe("JobService.getJobApplicationInsights", () => {
  it("tailors insights to big tech, startup and generic companies", async () => {
    const service = new JobService();

    mockJob(ownedJob({ companyName: "google", status: "APPLIED" }));
    const bigTech = await service.getJobApplicationInsights("user-1", "job-1");
    assert.ok(bigTech.personalizedInsights.some((i) => i.includes("LeetCode")));
    // The APPLIED status adds the follow-up insight on top of the two base ones.
    assert.equal(bigTech.personalizedInsights.length, 3);

    mockJob(ownedJob({ companyName: "Acme", status: "INTERVIEW" }));
    const startup = await service.getJobApplicationInsights("user-1", "job-1");
    assert.ok(startup.personalizedInsights.some((i) => i.includes("wore multiple hats")));

    mockJob(ownedJob({ companyName: "Acme Corporation", status: "INTERVIEW" }));
    const generic = await service.getJobApplicationInsights("user-1", "job-1");
    assert.equal(generic.personalizedInsights.length, 1);
    assert.ok(generic.personalizedInsights[0].includes("press releases"));
  });
});

describe("JobService.generateCoverLetterDraft", () => {
  const mockUser = (name: string | null) => {
    userDelegate.findUnique = async () => ({ id: "user-1", name, email: "u@example.com" });
  };

  it("references the attached resume when the user has a primary one", async () => {
    mockJob(ownedJob({ companyName: "Acme", role: "Engineer" }));
    mockUser("Yash");
    resumeDelegate.findFirst = async () => ({ id: "res-1", fileName: "cv.pdf" });

    const service = new JobService();
    const result = await service.generateCoverLetterDraft("user-1", "job-1");

    assert.match(result.draft, /Engineer position at Acme/);
    assert.match(result.draft, /the background detailed in my attached resume/);
    assert.match(result.draft, /Sincerely,\nYash/);
  });

  it("falls back to generic skills copy and name for incomplete profiles", async () => {
    mockJob(ownedJob({ companyName: null, role: null }));
    mockUser(null);
    resumeDelegate.findFirst = async () => null;

    const service = new JobService();
    const result = await service.generateCoverLetterDraft("user-1", "job-1");

    assert.match(result.draft, /the open role position at the hiring team/);
    assert.match(result.draft, /my relevant experience and technical skills/);
    assert.match(result.draft, /Sincerely,\nA Passionate Professional/);
  });
});

describe("JobService.compareJobOfferWithMarket", () => {
  it("requires the OFFER stage", async () => {
    mockJob(ownedJob({ status: "APPLIED" }));

    const service = new JobService();
    await expectApiError(() => service.compareJobOfferWithMarket("user-1", "job-1"), 400);
  });

  it("compares the parsed offer against the role market average", async () => {
    mockJob(ownedJob({ status: "OFFER", role: "Senior Engineer", salaryRange: "$170k - $190k" }));

    const service = new JobService();
    const result = await service.compareJobOfferWithMarket("user-1", "job-1");

    assert.equal(result.offerValue, "$190,000");
    assert.equal(result.marketAverage, "$150,000");
    // (190000 - 150000) / 150000 = 26.7% -> 27 above.
    assert.equal(result.percentageDifference, 27);
    assert.match(result.comparisonMessage, /approximately 27% above the market average/);
  });

  it("treats a missing salary range as the market average", async () => {
    mockJob(ownedJob({ status: "OFFER", role: "Manager", salaryRange: null }));

    const service = new JobService();
    const result = await service.compareJobOfferWithMarket("user-1", "job-1");

    assert.equal(result.marketAverage, "$160,000");
    assert.equal(result.percentageDifference, 0);
    assert.match(result.comparisonMessage, /right at the market average/);
  });

  it("treats an unparseable salary range as the market average", async () => {
    mockJob(ownedJob({ status: "OFFER", role: "Engineer", salaryRange: "DOE" }));

    const service = new JobService();
    const result = await service.compareJobOfferWithMarket("user-1", "job-1");

    assert.equal(result.offerValue, "$110,000");
    assert.equal(result.marketAverage, "$110,000");
    assert.equal(result.percentageDifference, 0);
  });

  it("flags a below-market offer for negotiation", async () => {
    mockJob(ownedJob({ status: "OFFER", role: "Manager", salaryRange: "$130k" }));

    const service = new JobService();
    const result = await service.compareJobOfferWithMarket("user-1", "job-1");

    // (130000 - 160000) / 160000 = -18.75% -> 19 below.
    assert.equal(result.percentageDifference, -19);
    assert.match(result.comparisonMessage, /19% below the market average. Consider negotiating/);
  });
});