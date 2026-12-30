import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { JobService } from "../src/services/job.service";
import { ApiError } from "../src/utils/ApiError";

interface JobDelegate {
  findUnique: (args: unknown) => Promise<unknown>;
}

const delegate = prisma.jobApplication as unknown as JobDelegate;
const originalFindUnique = delegate.findUnique;

afterEach(() => {
  delegate.findUnique = originalFindUnique;
});

const baseJob = (overrides: Record<string, unknown> = {}) => ({
  id: "job-1",
  userId: "user-1",
  companyName: "Acme",
  role: "Engineer",
  status: "APPLIED",
  jobUrl: null,
  location: null,
  salaryRange: null,
  ...overrides,
});

const mockJob = (overrides: Record<string, unknown> = {}) => {
  delegate.findUnique = async () => baseJob(overrides);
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

describe("JobService.generateFollowUpEmailDraft", () => {
  it("tailors the draft to applied, interview and other stages", async () => {
    const service = new JobService();

    mockJob({ status: "APPLIED" });
    const applied = await service.generateFollowUpEmailDraft("user-1", "job-1");
    assert.match(applied.draft.subject, /Following up on my application for Engineer at Acme/);
    assert.match(applied.draft.body, /Dear Hiring Team/);

    mockJob({ status: "INTERVIEW" });
    const interview = await service.generateFollowUpEmailDraft("user-1", "job-1");
    assert.match(interview.draft.subject, /Thank you - Interview for Engineer at Acme/);
    assert.match(interview.draft.body, /Dear Interviewer/);

    mockJob({ status: "OFFER" });
    const other = await service.generateFollowUpEmailDraft("user-1", "job-1");
    assert.equal(other.draft.subject, "Checking in regarding the Engineer position");
    assert.match(other.draft.body, /Hi Team/);
  });

  it("returns 404 for a foreign application", async () => {
    delegate.findUnique = async () => null;

    const service = new JobService();
    await expectApiError(
      () => service.generateFollowUpEmailDraft("user-1", "job-1"),
      404,
    );
  });
});

describe("JobService.generateInterviewFeedbackDraft", () => {
  it("builds a feedback request for rejected applications", async () => {
    mockJob({ status: "REJECTED" });

    const service = new JobService();
    const result = await service.generateInterviewFeedbackDraft(
      "user-1",
      "job-1",
    );

    assert.equal(result.status, "REJECTED");
    assert.equal(result.draft.subject, "Feedback Request - Engineer position at Acme");
    assert.match(result.draft.body, /would greatly appreciate any feedback/);
  });

  it("rejects non-rejected applications", async () => {
    mockJob({ status: "APPLIED" });

    const service = new JobService();
    await expectApiError(
      () => service.generateInterviewFeedbackDraft("user-1", "job-1"),
      400,
    );
  });

  it("returns 404 for a foreign application", async () => {
    delegate.findUnique = async () => null;

    const service = new JobService();
    await expectApiError(
      () => service.generateInterviewFeedbackDraft("user-1", "job-1"),
      404,
    );
  });
});

describe("JobService.checkApplicationCompleteness", () => {
  it("scores a fully populated application as complete", async () => {
    mockJob({
      jobUrl: "https://acme.example/jobs/1",
      location: "Remote",
      salaryRange: "$120k",
    });

    const service = new JobService();
    const result = await service.checkApplicationCompleteness("user-1", "job-1");

    assert.equal(result.completenessScore, 100);
    assert.equal(result.isComplete, true);
    assert.deepEqual(result.missingFields, []);
    assert.deepEqual(result.suggestions, []);
  });

  it("lists missing location and salary suggestions for a partial record", async () => {
    mockJob({ jobUrl: "https://acme.example/jobs/1" });

    const service = new JobService();
    const result = await service.checkApplicationCompleteness("user-1", "job-1");

    assert.equal(result.completenessScore, 60);
    assert.equal(result.isComplete, false);
    assert.deepEqual(result.missingFields, ["Location", "Salary Information"]);
    assert.equal(result.suggestions.length, 2);
  });

  it("scores an empty tracking record at 40 and lists all fields", async () => {
    mockJob();

    const service = new JobService();
    const result = await service.checkApplicationCompleteness("user-1", "job-1");

    assert.equal(result.completenessScore, 40);
    assert.equal(result.isComplete, false);
    assert.deepEqual(result.missingFields, [
      "Job URL",
      "Location",
      "Salary Information",
    ]);
    assert.equal(result.suggestions.length, 3);
  });

  it("returns 404 for a foreign application", async () => {
    delegate.findUnique = async () => null;

    const service = new JobService();
    await expectApiError(
      () => service.checkApplicationCompleteness("user-1", "job-1"),
      404,
    );
  });
});
