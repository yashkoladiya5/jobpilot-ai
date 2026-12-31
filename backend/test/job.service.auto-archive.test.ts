import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { JobService } from "../src/services/job.service";
import { ApiError } from "../src/utils/ApiError";

interface Delegate {
  findMany: (args: unknown) => Promise<unknown[]>;
  update: (args: unknown) => Promise<unknown>;
  updateMany: (args: unknown) => Promise<{ count: number }>;
}

interface TransactionHost {
  $transaction: (operations: readonly unknown[]) => Promise<unknown[]>;
}

const delegate = prisma.jobApplication as unknown as Delegate;
const transactionHost = prisma as unknown as TransactionHost;
const originalFindMany = delegate.findMany;
const originalUpdate = delegate.update;
const originalUpdateMany = delegate.updateMany;
const originalTransaction = transactionHost.$transaction;

afterEach(() => {
  delegate.findMany = originalFindMany;
  delegate.update = originalUpdate;
  delegate.updateMany = originalUpdateMany;
  transactionHost.$transaction = originalTransaction;
});

describe("JobService.runAutoArchiving", () => {
  it("returns a zero count without updating when nothing is stale", async () => {
    let updated = false;
    delegate.findMany = async () => [];
    delegate.update = async () => {
      updated = true;
      return {};
    };
    transactionHost.$transaction = async (ops) => Promise.all(ops as Promise<unknown>[]);

    const service = new JobService();
    const result = await service.runAutoArchiving("user-1");

    assert.equal(result.archivedCount, 0);
    assert.match(result.message, /No stale job applications/);
    assert.equal(updated, false);
  });

  it("bounds the stale scan and archives every row in one transaction", async () => {
    let findArgs: Record<string, unknown> | undefined;
    const updateArgs: { id: string; notes: string }[] = [];

    delegate.findMany = async (args) => {
      findArgs = args as Record<string, unknown>;
      return [
        { id: "job-1", notes: "existing notes" },
        { id: "job-2", notes: null },
      ];
    };
    delegate.update = async (args) => {
      const record = args as {
        where: { id: string };
        data: { status: string; notes: string };
      };
      updateArgs.push({
        id: record.where.id,
        notes: record.data.notes,
      });
      assert.equal(record.data.status, "WITHDRAWN");
      return { id: record.where.id };
    };
    let transactionCalls = 0;
    transactionHost.$transaction = async (ops) => {
      transactionCalls += 1;
      return Promise.all(ops as Promise<unknown>[]);
    };

    const service = new JobService();
    const result = await service.runAutoArchiving("user-1");

    // The scan is bounded so a huge stale set cannot fan out unbounded.
    assert.equal(findArgs?.take, 500);
    const where = findArgs?.where as Record<string, unknown>;
    assert.equal(where.userId, "user-1");
    assert.equal(where.status, "APPLIED");

    // One transaction, one update per stale row, notes preserved.
    assert.equal(transactionCalls, 1);
    assert.equal(updateArgs.length, 2);
    assert.match(updateArgs[0].notes, /^\[AUTO-ARCHIVED on .+\] No update for 45\+ days\.\n/);
    assert.match(updateArgs[0].notes, /existing notes$/);
    assert.match(updateArgs[1].notes, /^\[AUTO-ARCHIVED on .+\] No update for 45\+ days\.\n$/);
    assert.equal(result.archivedCount, 2);
    assert.match(result.message, /auto-archived 2 stale/);
  });

  it("propagates a failure instead of reporting a partial archive", async () => {
    delegate.findMany = async () => [{ id: "job-1", notes: "" }];
    delegate.update = async () => {
      throw new Error("update failed");
    };
    transactionHost.$transaction = async (ops) => Promise.all(ops as Promise<unknown>[]);

    const service = new JobService();
    await assert.rejects(
      () => service.runAutoArchiving("user-1"),
      /update failed/,
    );
  });
});

describe("JobService.archiveOldApplications", () => {
  it("archives old non-terminal applications scoped to the owner", async () => {
    let findArgs: Record<string, unknown> | undefined;
    let updateArgs: Record<string, unknown> | undefined;
    delegate.findMany = async (args) => {
      findArgs = args as Record<string, unknown>;
      return [{ id: "job-1" }, { id: "job-2" }];
    };
    delegate.updateMany = async (args) => {
      updateArgs = args as Record<string, unknown>;
      return { count: 2 };
    };

    const service = new JobService();
    const result = await service.archiveOldApplications("user-1", 60);

    const where = findArgs?.where as {
      userId?: string;
      updatedAt?: { lte?: Date };
      status?: { notIn?: string[] };
    };
    assert.equal(where.userId, "user-1");
    assert.ok(where.updatedAt?.lte instanceof Date);
    assert.deepEqual(where.status?.notIn, ["REJECTED", "WITHDRAWN", "OFFER"]);
    assert.deepEqual(findArgs?.select, { id: true });

    const updateWhere = updateArgs?.where as {
      id?: { in?: string[] };
      userId?: string;
    };
    assert.deepEqual(updateWhere.id?.in, ["job-1", "job-2"]);
    assert.equal(updateWhere.userId, "user-1");
    assert.deepEqual(updateArgs?.data, { status: "WITHDRAWN" });

    assert.equal(result.count, 2);
    assert.deepEqual(result.jobIds, ["job-1", "job-2"]);
    assert.match(result.message, /older than 60 days/);
  });

  it("rejects non-positive, fractional, and non-finite windows before querying", async () => {
    let queried = false;
    delegate.findMany = async () => {
      queried = true;
      return [];
    };
    delegate.updateMany = async () => {
      queried = true;
      return { count: 0 };
    };

    const service = new JobService();
    for (const days of [0, -5, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      await assert.rejects(
        () => service.archiveOldApplications("user-1", days),
        (error: unknown) => {
          assert.ok(error instanceof ApiError);
          assert.equal(error.statusCode, 400);
          return true;
        },
      );
    }
    assert.equal(queried, false);
  });

  it("returns a zero result without updating when nothing is old enough", async () => {
    let updated = false;
    delegate.findMany = async () => [];
    delegate.updateMany = async () => {
      updated = true;
      return { count: 0 };
    };

    const service = new JobService();
    const result = await service.archiveOldApplications("user-1");

    assert.equal(result.count, 0);
    assert.equal(result.message, "No old applications found to archive.");
    assert.equal(updated, false);
  });
});