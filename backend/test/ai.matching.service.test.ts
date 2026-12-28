import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { MatchingService } from "../src/services/ai/matching.service";
import { ApiError } from "../src/utils/ApiError";

interface JobDelegate {
  findFirst: (args: unknown) => Promise<unknown>;
  findMany: (args: unknown) => Promise<unknown[]>;
}

interface ResumeDelegate {
  findFirst: (args: unknown) => Promise<unknown>;
}

const jobDelegate = prisma.jobAnalysis as unknown as JobDelegate;
const resumeDelegate = prisma.resume as unknown as ResumeDelegate;
const originalJobFindFirst = jobDelegate.findFirst;
const originalJobFindMany = jobDelegate.findMany;
const originalResumeFindFirst = resumeDelegate.findFirst;

afterEach(() => {
  jobDelegate.findFirst = originalJobFindFirst;
  jobDelegate.findMany = originalJobFindMany;
  resumeDelegate.findFirst = originalResumeFindFirst;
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

describe("MatchingService.getMatchResult", () => {
  it("returns the analysis scoped to the owner", async () => {
    let args: { where: Record<string, unknown> } | undefined;
    jobDelegate.findFirst = async (a) => {
      args = a as typeof args;
      return { id: "match-1", userId: "user-1", resumeMatchScore: 82 };
    };

    const service = new MatchingService();
    const result = await service.getMatchResult("match-1", "user-1");

    assert.deepEqual(args?.where, { id: "match-1", userId: "user-1" });
    assert.equal(result.id, "match-1");
  });

  it("returns 404 for a missing or foreign match", async () => {
    jobDelegate.findFirst = async () => null;

    const service = new MatchingService();
    await expectApiError(() => service.getMatchResult("match-x", "user-1"), 404);
  });
});

describe("MatchingService.getTopMatchesForResume", () => {
  it("orders by match score and honours the bounded limit", async () => {
    resumeDelegate.findFirst = async () => ({ id: "res-1", userId: "user-1" });
    let args: { where: Record<string, unknown>; orderBy: unknown; take: number } | undefined;
    jobDelegate.findMany = async (a) => {
      args = a as typeof args;
      return [];
    };

    const service = new MatchingService();
    await service.getTopMatchesForResume("res-1", "user-1", 999);

    // The clamp caps an oversized limit at 50.
    assert.equal(args?.take, 50);
    assert.deepEqual(args?.orderBy, { resumeMatchScore: "desc" });
    assert.deepEqual(args?.where, { userId: "user-1", resumeMatchScore: { not: null } });
  });

  it("falls back to the default limit for a zero or invalid limit", async () => {
    resumeDelegate.findFirst = async () => ({ id: "res-1", userId: "user-1" });
    const takes: number[] = [];
    jobDelegate.findMany = async (a) => {
      takes.push((a as { take: number }).take);
      return [];
    };

    const service = new MatchingService();
    await service.getTopMatchesForResume("res-1", "user-1", 0);
    await service.getTopMatchesForResume("res-1", "user-1", Number.NaN);
    await service.getTopMatchesForResume("res-1", "user-1", 3.7);

    // Zero and NaN collapse to the default 5; fractional limits floor.
    assert.deepEqual(takes, [5, 5, 3]);
  });

  it("does not scan matches for a resume owned by someone else", async () => {
    resumeDelegate.findFirst = async () => null;
    let scanned = false;
    jobDelegate.findMany = async () => {
      scanned = true;
      return [];
    };

    const service = new MatchingService();
    await expectApiError(
      () => service.getTopMatchesForResume("res-foreign", "user-1"),
      404,
    );
    assert.equal(scanned, false);
  });
});

describe("MatchingService.getMatchDetails", () => {
  it("maps the stored analysis into the client shape", async () => {
    jobDelegate.findFirst = async () => ({
      id: "match-1",
      userId: "user-1",
      resumeMatchScore: 77,
      missingSkills: ["Docker"],
      recommendedChanges: ["Add metrics"],
      job: { role: "Engineer", companyName: "Acme" },
      analyzedAt: new Date("2026-05-01T00:00:00Z"),
    });

    const service = new MatchingService();
    const details = await service.getMatchDetails("match-1", "user-1");

    assert.equal(details.score, 77);
    assert.deepEqual(details.missingSkills, ["Docker"]);
    assert.deepEqual(details.recommendedChanges, ["Add metrics"]);
    assert.equal(details.jobRole, "Engineer");
    assert.equal(details.company, "Acme");
  });

  it("defaults missing skills, changes and job fields", async () => {
    jobDelegate.findFirst = async () => ({
      id: "match-1",
      userId: "user-1",
      resumeMatchScore: 60,
      missingSkills: null,
      recommendedChanges: null,
      job: null,
      analyzedAt: new Date("2026-05-01T00:00:00Z"),
    });

    const service = new MatchingService();
    const details = await service.getMatchDetails("match-1", "user-1");

    assert.deepEqual(details.missingSkills, []);
    assert.deepEqual(details.recommendedChanges, []);
    assert.equal(details.jobRole, "Unknown");
    assert.equal(details.company, "Unknown");
  });

  it("rejects an analysis without a computed score", async () => {
    jobDelegate.findFirst = async () => ({
      id: "match-1",
      userId: "user-1",
      resumeMatchScore: null,
    });

    const service = new MatchingService();
    await expectApiError(() => service.getMatchDetails("match-1", "user-1"), 400);
  });
});

describe("MatchingService.getRecentMatches", () => {
  it("maps recent completed matches with improvement counts", async () => {
    let args: { where: Record<string, unknown>; orderBy: unknown; take: number } | undefined;
    jobDelegate.findMany = async (a) => {
      args = a as typeof args;
      return [
        {
          id: "m-1",
          resumeMatchScore: 90,
          recommendedChanges: ["a", "b", "c"],
          analyzedAt: new Date("2026-06-01T00:00:00Z"),
          job: { role: "Eng", companyName: "Acme", location: "Remote" },
        },
        {
          id: "m-2",
          resumeMatchScore: 70,
          recommendedChanges: "not-an-array",
          analyzedAt: new Date("2026-05-01T00:00:00Z"),
          job: null,
        },
      ];
    };

    const service = new MatchingService();
    const matches = await service.getRecentMatches("user-1", 2);

    assert.deepEqual(args?.orderBy, { analyzedAt: "desc" });
    assert.equal(args?.take, 2);
    assert.equal(matches.length, 2);
    assert.equal(matches[0].score, 90);
    assert.equal(matches[0].priorityImprovementsCount, 3);
    // A non-array changes field counts as zero, and missing jobs fall back.
    assert.equal(matches[1].priorityImprovementsCount, 0);
    assert.equal(matches[1].jobRole, "Unknown");
    assert.equal(matches[1].company, "Unknown");
    assert.equal(matches[1].location, "Unknown");
  });
});