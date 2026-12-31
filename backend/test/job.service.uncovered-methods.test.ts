import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { JobService } from "../src/services/job.service";
import { ApiError } from "../src/utils/ApiError";

interface Delegate {
  findFirst: (args: unknown) => Promise<unknown>;
}

const delegate = prisma.jobApplication as unknown as Delegate;
const originalFindFirst = delegate.findFirst;
const originalRandom = Math.random;

afterEach(() => {
  delegate.findFirst = originalFindFirst;
  Math.random = originalRandom;
});

const baseJob = (overrides: Record<string, unknown> = {}) => ({
  id: "job-1",
  userId: "user-1",
  companyName: "Acme",
  role: "Engineer",
  status: "APPLIED",
  ...overrides,
});

describe("JobService.getJobById", () => {
  it("loads an owned job with trimmed ids and reports a missing one as 404", async () => {
    let lookupArgs: unknown;
    delegate.findFirst = async (args) => {
      lookupArgs = args;
      return baseJob();
    };

    const service = new JobService();
    const job = await service.getJobById(" user-1 ", " job-1 ");

    assert.equal(job.id, "job-1");
    assert.deepEqual(
      (lookupArgs as { where: { id: string; userId: string } }).where,
      { id: "job-1", userId: "user-1" },
    );

    delegate.findFirst = async () => null;
    await assert.rejects(
      () => service.getJobById("user-1", "job-missing"),
      (error: unknown) => {
        assert.ok(error instanceof ApiError);
        assert.equal(error.statusCode, 404);
        return true;
      },
    );
  });
});

describe("JobService.calculateJobMatchScore", () => {
  it("reports lower-bound matches with the tailoring recommendation", async () => {
    delegate.findFirst = async () => baseJob();
    Math.random = () => 0;

    const service = new JobService();
    const result = await service.calculateJobMatchScore("user-1", "job-1");

    assert.equal(result.jobId, "job-1");
    assert.equal(result.matchScore, 50);
    assert.equal(result.strengths.length, 2);
    assert.equal(result.weaknesses.length, 2);
    assert.match(result.recommendation, /consider tailoring/i);
  });

  it("reports upper-bound matches with the strong-match recommendation", async () => {
    delegate.findFirst = async () => baseJob();
    Math.random = () => 0.9999;

    const service = new JobService();
    const result = await service.calculateJobMatchScore("user-1", "job-1");

    assert.equal(result.matchScore, 89);
    assert.match(result.recommendation, /Strong match/);
  });
});

describe("JobService.getMatchScoreExplainability", () => {
  it("returns deterministic breakdown and keyword slices at the bounds", async () => {
    delegate.findFirst = async () => baseJob();

    const service = new JobService();
    Math.random = () => 0;
    const low = await service.getMatchScoreExplainability("user-1", "job-1");
    assert.equal(low.overallScore, 50);
    assert.deepEqual(low.breakdown, {
      skillsMatch: 45,
      experienceMatch: 45,
      educationMatch: 100,
      keywordDensity: 30,
    });
    assert.deepEqual(low.missingKeywords, ["GraphQL"]);
    assert.deepEqual(low.matchedKeywords, ["React", "Node.js"]);

    Math.random = () => 0.9999;
    const high = await service.getMatchScoreExplainability("user-1", "job-1");
    assert.equal(high.overallScore, 89);
    assert.deepEqual(high.breakdown, {
      skillsMatch: 93,
      experienceMatch: 98,
      educationMatch: 100,
      keywordDensity: 89,
    });
    assert.deepEqual(high.missingKeywords, ["GraphQL", "Kubernetes", "Microservices"]);
    assert.equal(high.matchedKeywords.length, 5);
  });
});
