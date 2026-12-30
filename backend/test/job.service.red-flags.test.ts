import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { JobService } from "../src/services/job.service";
import { ApiError } from "../src/utils/ApiError";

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
    status: "APPLIED",
    salaryRange: null,
    ...overrides,
  });
};

const cleanDescription =
  "We are hiring a thoughtful backend engineer to build dependable services for our customers.";
const riskyDescription =
  "You will wear many hats in a fast-paced environment under pressure. We are a family and work hard play hard. Looking for a rockstar developer.";

describe("JobService.detectJobRedFlags", () => {
  it("rejects descriptions that are too short to analyze", async () => {
    mockJob();

    const service = new JobService();
    await assert.rejects(
      () => service.detectJobRedFlags("user-1", "job-1", "too short"),
      (error: unknown) => {
        assert.ok(error instanceof ApiError);
        assert.equal(error.statusCode, 400);
        return true;
      },
    );
  });

  it("collects textual and compensation red flags into a cautious assessment", async () => {
    mockJob({ salaryRange: "Competitive" });

    const service = new JobService();
    const result = await service.detectJobRedFlags(
      "user-1",
      "job-1",
      riskyDescription,
    );

    assert.equal(result.totalFlags, 5);
    assert.deepEqual(
      result.flagsDetected.map((flag) => flag.issue),
      [
        "Vague Role Boundaries",
        "High Stress Potential",
        "Culture Masking",
        "Unrealistic Expectations",
        "Opaque Compensation",
      ],
    );
    assert.match(result.overallAssessment, /Proceed with caution/);
  });

  it("detects vague compensation case-insensitively", async () => {
    mockJob({ salaryRange: "doe" });

    const service = new JobService();
    const result = await service.detectJobRedFlags(
      "user-1",
      "job-1",
      cleanDescription,
    );

    assert.equal(result.totalFlags, 1);
    assert.equal(result.flagsDetected[0].issue, "Opaque Compensation");
    assert.match(result.overallAssessment, /keep an eye on/);
  });

  it("reports no flags for a clear description and numeric salary", async () => {
    mockJob({ salaryRange: "$120k - $150k" });

    const service = new JobService();
    const result = await service.detectJobRedFlags(
      "user-1",
      "job-1",
      cleanDescription,
    );

    assert.equal(result.totalFlags, 0);
    assert.deepEqual(result.flagsDetected, []);
    assert.match(result.overallAssessment, /No major textual red flags/);
  });
});
