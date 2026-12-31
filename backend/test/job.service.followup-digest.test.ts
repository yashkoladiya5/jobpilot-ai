import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { JobService } from "../src/services/job.service";
import { ApiError } from "../src/utils/ApiError";
import { MS_PER_DAY } from "../src/utils/dates";

interface UserDelegate {
  findUnique: (args: unknown) => Promise<unknown>;
}

interface JobDelegate {
  count: (args: unknown) => Promise<number>;
  findMany: (args: unknown) => Promise<unknown[]>;
}

const userDelegate = prisma.user as unknown as UserDelegate;
const jobDelegate = prisma.jobApplication as unknown as JobDelegate;
const originalUserFindUnique = userDelegate.findUnique;
const originalCount = jobDelegate.count;
const originalFindMany = jobDelegate.findMany;

afterEach(() => {
  userDelegate.findUnique = originalUserFindUnique;
  jobDelegate.count = originalCount;
  jobDelegate.findMany = originalFindMany;
});

const mockUser = () => {
  userDelegate.findUnique = async () => ({
    id: "user-1",
    email: "user@example.com",
  });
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

describe("JobService.getFollowUpDigest", () => {
  it("classifies stale applications by urgency and bounds the digest scan", async () => {
    mockUser();
    let countArgs: Record<string, unknown> | undefined;
    let findArgs: Record<string, unknown> | undefined;
    jobDelegate.count = async (args) => {
      countArgs = args as Record<string, unknown>;
      return 5;
    };
    jobDelegate.findMany = async (args) => {
      findArgs = args as Record<string, unknown>;
      return [
        {
          id: "job-high",
          companyName: "Alpha",
          role: "Engineer",
          updatedAt: new Date(Date.now() - 10 * MS_PER_DAY),
        },
        {
          id: "job-medium",
          companyName: "Beta",
          role: "Designer",
          updatedAt: new Date(Date.now() - 7 * MS_PER_DAY),
        },
        {
          id: "job-low",
          companyName: "Gamma",
          role: "Manager",
          updatedAt: new Date(Date.now() - 4 * MS_PER_DAY),
        },
      ];
    };

    const service = new JobService();
    const result = await service.getFollowUpDigest("user-1", 3);

    const assertWhere = (where: Record<string, unknown> | undefined) => {
      assert.equal(where?.userId, "user-1");
      assert.equal(where?.status, "APPLIED");
      assert.ok(
        (where?.updatedAt as { lt?: Date } | undefined)?.lt instanceof Date,
      );
    };
    assertWhere(countArgs?.where as Record<string, unknown> | undefined);
    assertWhere(findArgs?.where as Record<string, unknown> | undefined);
    assert.equal(findArgs?.take, 50);
    assert.deepEqual(findArgs?.orderBy, { updatedAt: "asc" });

    assert.equal(result.quietDaysThreshold, 3);
    assert.equal(result.applicationsNeedingFollowUp, 5);
    assert.equal(result.digest.length, 3);
    assert.equal(result.digest[0].urgency, "high");
    assert.equal(result.digest[1].urgency, "medium");
    assert.equal(result.digest[2].urgency, "low");
    assert.equal(result.digest[0].daysSinceUpdate, 10);
    assert.match(result.digest[0].draftMessage, /Alpha team/);
    assert.match(result.digest[0].draftMessage, /Engineer application/);
    assert.match(result.message, /5 application\(s\) have gone quiet for 3\+ days/);
    assert.match(result.message, /Alpha \(10d\)/);
  });

  it("returns an empty digest when every active application is fresh", async () => {
    mockUser();
    jobDelegate.count = async () => 0;
    jobDelegate.findMany = async () => [];

    const service = new JobService();
    const result = await service.getFollowUpDigest("user-1", 7);

    assert.equal(result.applicationsNeedingFollowUp, 0);
    assert.deepEqual(result.digest, []);
    assert.match(result.message, /Nothing stale/);
  });

  it("rejects a non-positive quiet window before querying applications", async () => {
    mockUser();
    let queried = false;
    jobDelegate.count = async () => {
      queried = true;
      return 0;
    };
    jobDelegate.findMany = async () => {
      queried = true;
      return [];
    };

    const service = new JobService();
    await expectApiError(() => service.getFollowUpDigest("user-1", 0), 400);
    await expectApiError(() => service.getFollowUpDigest("user-1", Number.NaN), 400);
    await expectApiError(
      () => service.getFollowUpDigest("user-1", Number.POSITIVE_INFINITY),
      400,
    );
    await expectApiError(() => service.getFollowUpDigest("user-1", -30), 400);
    assert.equal(queried, false);
  });

  it("returns 404 when the user does not exist", async () => {
    userDelegate.findUnique = async () => null;

    const service = new JobService();
    await expectApiError(() => service.getFollowUpDigest("missing-user"), 404);
  });
});
