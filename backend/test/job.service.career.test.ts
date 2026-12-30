import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { JobService } from "../src/services/job.service";
import { ApiError } from "../src/utils/ApiError";

interface JobDelegate {
  findFirst: (args: unknown) => Promise<unknown>;
  findUnique: (args: unknown) => Promise<unknown>;
}

const delegate = prisma.jobApplication as unknown as JobDelegate;
const originalFindFirst = delegate.findFirst;
const originalFindUnique = delegate.findUnique;

afterEach(() => {
  delegate.findFirst = originalFindFirst;
  delegate.findUnique = originalFindUnique;
});

const baseJob = (overrides: Record<string, unknown> = {}) => ({
  id: "job-1",
  userId: "user-1",
  companyName: "Acme",
  role: "Engineer",
  status: "APPLIED",
  salaryRange: null,
  location: null,
  jobUrl: null,
  notes: null,
  ...overrides,
});

const mockFindFirst = (overrides: Record<string, unknown> = {}) => {
  delegate.findFirst = async () => baseJob(overrides);
};

const mockFindUnique = (job: unknown) => {
  delegate.findUnique = async () => job;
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

describe("JobService.getInterviewPrepChecklist", () => {
  it("adds technical tasks for engineering and people-management roles", async () => {
    const service = new JobService();

    mockFindFirst({ role: "Senior Engineer" });
    const engineer = await service.getInterviewPrepChecklist("user-1", "job-1");
    const engineerTasks = engineer.checklist.find(
      (section) => section.category === "Role-Specific Prep",
    )?.tasks;
    assert.ok(engineerTasks?.some((task) => task.includes("LeetCode")));
    assert.ok(engineerTasks?.some((task) => task.includes("system design")));

    mockFindFirst({ role: "Engineering Manager" });
    const manager = await service.getInterviewPrepChecklist("user-1", "job-1");
    const managerTasks = manager.checklist.find(
      (section) => section.category === "Role-Specific Prep",
    )?.tasks;
    assert.ok(managerTasks?.some((task) => task.includes("team conflicts")));
    assert.equal(manager.checklist.length, 3);
  });

  it("keeps only the shared research and role tasks for other roles", async () => {
    mockFindFirst({ role: "Product Designer" });

    const service = new JobService();
    const result = await service.getInterviewPrepChecklist("user-1", "job-1");

    assert.deepEqual(
      result.checklist.map((section) => section.category),
      ["Research", "Role-Specific Prep", "Logistics"],
    );
    const roleTasks = result.checklist[1].tasks;
    assert.equal(roleTasks.length, 3);
    assert.ok(!roleTasks.some((task) => task.includes("LeetCode")));
    assert.ok(!roleTasks.some((task) => task.includes("team conflicts")));
  });
});

describe("JobService.generateInterviewQuestions", () => {
  it("tailors the question set by role family", async () => {
    const service = new JobService();

    mockFindFirst({ role: "Backend Developer" });
    const engineer = await service.generateInterviewQuestions("user-1", "job-1");
    assert.equal(engineer.questions.length, 6);
    assert.ok(engineer.questions.some((q) => q.includes("complex system")));

    mockFindFirst({ role: "Engineering Manager" });
    const lead = await service.generateInterviewQuestions("user-1", "job-1");
    assert.equal(lead.questions.length, 6);
    assert.ok(lead.questions.some((q) => q.includes("underperforming")));

    mockFindFirst({ role: "Designer" });
    const generic = await service.generateInterviewQuestions("user-1", "job-1");
    assert.equal(generic.questions.length, 3);
    assert.match(generic.message, /Mock interview questions generated/);
  });
});

describe("JobService.suggestResumeCustomization", () => {
  it("personalizes suggestions with the role and company", async () => {
    mockFindUnique(
      baseJob({ role: "Data Analyst", companyName: "Beta Corp" }),
    );

    const service = new JobService();
    const result = await service.suggestResumeCustomization("user-1", "job-1");

    assert.equal(result.role, "Data Analyst");
    assert.equal(result.company, "Beta Corp");
    assert.ok(result.suggestions[0].includes("data analyst"));
    assert.ok(result.suggestions[2].includes("Beta Corp"));
  });

  it("falls back when role and company are missing", async () => {
    mockFindUnique(baseJob({ role: null, companyName: null }));

    const service = new JobService();
    const result = await service.suggestResumeCustomization("user-1", "job-1");

    assert.ok(result.suggestions[0].includes("the job"));
    assert.ok(result.suggestions[2].includes("this company"));
  });
});

describe("JobService.evaluateJobFit", () => {
  it("scores interview-stage roles with salary information highest", async () => {
    mockFindUnique(
      baseJob({ status: "INTERVIEW", salaryRange: "$120k - $150k" }),
    );

    const service = new JobService();
    const result = await service.evaluateJobFit("user-1", "job-1");

    assert.equal(result.fitScore, 95);
    assert.match(result.message, /strong fit/);
  });

  it("scores minimal records as a moderate fit", async () => {
    mockFindUnique(
      baseJob({
        companyName: null,
        role: null,
        status: "SAVED",
        salaryRange: null,
      }),
    );

    const service = new JobService();
    const result = await service.evaluateJobFit("user-1", "job-1");

    assert.equal(result.fitScore, 50);
    assert.match(result.message, /moderate fit/);
  });

  it("returns 404 for a foreign application", async () => {
    mockFindUnique(null);

    const service = new JobService();
    await expectApiError(() => service.evaluateJobFit("user-1", "job-1"), 404);
  });
});

describe("JobService.checkApplicationCompletionStatus", () => {
  it("reports a complete record with no missing tracking fields", async () => {
    mockFindUnique(
      baseJob({ salaryRange: "$120k", location: "Remote" }),
    );

    const service = new JobService();
    const result = await service.checkApplicationCompletionStatus(
      "user-1",
      "job-1",
    );

    assert.equal(result.isComplete, true);
    assert.deepEqual(result.missingFields, []);
    assert.match(result.message, /fully complete/);
  });

  it("deterministically reports missing salary and location fields", async () => {
    mockFindUnique(baseJob({ salaryRange: null, location: null }));

    const service = new JobService();
    const first = await service.checkApplicationCompletionStatus(
      "user-1",
      "job-1",
    );
    const second = await service.checkApplicationCompletionStatus(
      "user-1",
      "job-1",
    );

    assert.equal(first.isComplete, false);
    assert.deepEqual(first.missingFields, [
      "Salary Expectation",
      "Location",
    ]);
    assert.deepEqual(second.missingFields, first.missingFields);
    assert.match(first.message, /missing 2 important fields/);
  });

  it("returns 404 for a foreign application", async () => {
    mockFindUnique(null);

    const service = new JobService();
    await expectApiError(
      () => service.checkApplicationCompletionStatus("user-1", "job-1"),
      404,
    );
  });
});
