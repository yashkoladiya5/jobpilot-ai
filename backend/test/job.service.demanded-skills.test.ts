import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { JobService } from "../src/services/job.service";
import { ApiError } from "../src/utils/ApiError";

interface AnalysisDelegate {
  count: (args: unknown) => Promise<number>;
  findMany: (args: unknown) => Promise<unknown[]>;
}

const delegate = prisma.jobAnalysis as unknown as AnalysisDelegate;
const originalCount = delegate.count;
const originalFindMany = delegate.findMany;

afterEach(() => {
  delegate.count = originalCount;
  delegate.findMany = originalFindMany;
});

const analyses = [
  {
    id: "a1",
    requiredSkills: ["React", "Node.js"],
    preferredSkills: ["GraphQL", "react"],
  },
  {
    id: "a2",
    requiredSkills: ["node.js", "TypeScript", 123],
    preferredSkills: null,
  },
  {
    id: "a3",
    requiredSkills: "not-an-array",
    preferredSkills: ["GraphQL"],
  },
];

describe("JobService.getDemandedSkillsReport", () => {
  it("tallies skills case-insensitively and bounds the analysis scan", async () => {
    let countArgs: Record<string, unknown> | undefined;
    let findArgs: Record<string, unknown> | undefined;
    delegate.count = async (args) => {
      countArgs = args as Record<string, unknown>;
      return 7;
    };
    delegate.findMany = async (args) => {
      findArgs = args as Record<string, unknown>;
      return analyses;
    };

    const service = new JobService();
    const result = await service.getDemandedSkillsReport("user-1");

    assert.deepEqual(countArgs?.where, {
      userId: "user-1",
      status: "COMPLETED",
    });
    assert.deepEqual(findArgs?.where, {
      userId: "user-1",
      status: "COMPLETED",
    });
    assert.equal(findArgs?.take, 500);
    assert.deepEqual(findArgs?.orderBy, { analyzedAt: "desc" });
    assert.deepEqual(findArgs?.select, {
      id: true,
      requiredSkills: true,
      preferredSkills: true,
    });

    assert.equal(result.analysesConsidered, 7);
    assert.deepEqual(result.topSkills, [
      { skill: "graphql", jobCount: 2, requiredIn: 0, preferredIn: 2 },
      { skill: "node.js", jobCount: 2, requiredIn: 2, preferredIn: 0 },
      { skill: "react", jobCount: 2, requiredIn: 1, preferredIn: 1 },
      { skill: "typescript", jobCount: 1, requiredIn: 1, preferredIn: 0 },
    ]);
    assert.match(result.message, /graphql tops your demand list across 7 analyzed job/);
  });

  it("slices the ranked skills to the requested limit", async () => {
    delegate.count = async () => 3;
    delegate.findMany = async () => analyses;

    const service = new JobService();
    const result = await service.getDemandedSkillsReport("user-1", 2);

    assert.deepEqual(
      result.topSkills.map((entry) => entry.skill),
      ["graphql", "node.js"],
    );
  });

  it("rejects invalid limits before querying the analysis table", async () => {
    let queried = false;
    delegate.count = async () => {
      queried = true;
      return 0;
    };
    delegate.findMany = async () => {
      queried = true;
      return [];
    };

    const service = new JobService();
    for (const limit of [0, -3, 2.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      await assert.rejects(
        () => service.getDemandedSkillsReport("user-1", limit),
        (error: unknown) => {
          assert.ok(error instanceof ApiError);
          assert.equal(error.statusCode, 400);
          return true;
        },
      );
    }
    assert.equal(queried, false);
  });

  it("returns an empty report and guidance when no completed analyses exist", async () => {
    delegate.count = async () => 0;
    delegate.findMany = async () => [];

    const service = new JobService();
    const result = await service.getDemandedSkillsReport("user-1");

    assert.equal(result.analysesConsidered, 0);
    assert.deepEqual(result.topSkills, []);
    assert.match(result.message, /Complete a job analysis first/);
  });
});
