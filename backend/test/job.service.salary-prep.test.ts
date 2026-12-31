import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { JobService } from "../src/services/job.service";

interface JobDelegate {
  findFirst: (args: unknown) => Promise<unknown>;
}

const delegate = prisma.jobApplication as unknown as JobDelegate;
const originalFindFirst = delegate.findFirst;

afterEach(() => {
  delegate.findFirst = originalFindFirst;
});

const mockJob = (overrides: Record<string, unknown> = {}) => {
  delegate.findFirst = async () => ({
    id: "job-1",
    userId: "user-1",
    companyName: "Acme",
    role: "Engineer",
    salaryRange: null,
    ...overrides,
  });
};

describe("JobService.getSalaryNegotiationPrep", () => {
  it("anchors the target ask 5% above a parsed salary range", async () => {
    mockJob({ salaryRange: "$100k - $150k" });

    const service = new JobService();
    const result = await service.getSalaryNegotiationPrep("user-1", "job-1");

    assert.equal(result.jobId, "job-1");
    assert.equal(result.company, "Acme");
    assert.equal(result.role, "Engineer");
    assert.equal(result.hasSalaryInfo, true);
    assert.equal(result.salaryRangeDisplay, "$100k – $150k");
    assert.equal(result.marketAverage, "$125,000");
    assert.equal(result.recommendedTargetAsk, "$157,500");
    assert.ok(
      result.negotiationTips.some((tip) => tip.includes("$157,500")),
    );
  });

  it("formats rounded thousands without a trailing .0 in the display range", async () => {
    mockJob({ salaryRange: "$120,040 - $150,000" });

    const service = new JobService();
    const result = await service.getSalaryNegotiationPrep("user-1", "job-1");

    assert.equal(result.hasSalaryInfo, true);
    assert.equal(result.salaryRangeDisplay, "$120k – $150k");
    assert.equal(result.marketAverage, "$135,020");
    assert.equal(result.recommendedTargetAsk, "$157,500");
  });

  it("uses compact display for a single parsed figure", async () => {
    mockJob({ salaryRange: "$120k" });

    const service = new JobService();
    const result = await service.getSalaryNegotiationPrep("user-1", "job-1");

    assert.equal(result.hasSalaryInfo, true);
    assert.equal(result.salaryRangeDisplay, "$120k");
    assert.equal(result.marketAverage, "$120,000");
    assert.equal(result.recommendedTargetAsk, "$126,000");
  });

  it("falls back to the default band when no salary range is stored", async () => {
    mockJob({ salaryRange: null });

    const service = new JobService();
    const result = await service.getSalaryNegotiationPrep("user-1", "job-1");

    assert.equal(result.hasSalaryInfo, false);
    assert.equal(result.salaryRangeDisplay, "");
    assert.equal(result.marketAverage, "$110,000");
    assert.equal(result.recommendedTargetAsk, "$136,500");
  });

  it("treats non-numeric salary text as missing instead of using a zero bound", async () => {
    mockJob({ salaryRange: "Competitive" });

    const service = new JobService();
    const result = await service.getSalaryNegotiationPrep("user-1", "job-1");

    assert.equal(result.hasSalaryInfo, false);
    assert.equal(result.salaryRangeDisplay, "");
    assert.equal(result.marketAverage, "$110,000");
    assert.equal(result.recommendedTargetAsk, "$136,500");
  });
});
