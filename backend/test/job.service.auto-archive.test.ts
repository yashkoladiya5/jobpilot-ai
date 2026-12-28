import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { JobService } from "../src/services/job.service";

interface Delegate {
  findMany: (args: unknown) => Promise<unknown[]>;
  update: (args: unknown) => Promise<unknown>;
}

interface TransactionHost {
  $transaction: (operations: readonly unknown[]) => Promise<unknown[]>;
}

const delegate = prisma.jobApplication as unknown as Delegate;
const transactionHost = prisma as unknown as TransactionHost;
const originalFindMany = delegate.findMany;
const originalUpdate = delegate.update;
const originalTransaction = transactionHost.$transaction;

afterEach(() => {
  delegate.findMany = originalFindMany;
  delegate.update = originalUpdate;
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