import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { ResumeService } from "../src/services/resume.service";
import { ApiError } from "../src/utils/ApiError";

interface ResumeDelegate {
  findFirst: (args: unknown) => Promise<unknown>;
  update: (args: unknown) => Promise<unknown>;
  updateMany: (args: unknown) => Promise<{ count: number }>;
}

interface TransactionHost {
  $transaction: (operations: readonly unknown[]) => Promise<unknown[]>;
}

const delegate = prisma.resume as unknown as ResumeDelegate;
const transactionHost = prisma as unknown as TransactionHost;
const originalFindFirst = delegate.findFirst;
const originalUpdate = delegate.update;
const originalUpdateMany = delegate.updateMany;
const originalTransaction = transactionHost.$transaction;

afterEach(() => {
  delegate.findFirst = originalFindFirst;
  delegate.update = originalUpdate;
  delegate.updateMany = originalUpdateMany;
  transactionHost.$transaction = originalTransaction;
});

const ownedResume = { id: "r-2", userId: "user-1", fileName: "resume.pdf" };

describe("ResumeService.getPrimaryResume", () => {
  it("returns the primary resume when one exists", async () => {
    let args: { where: Record<string, unknown> } | undefined;
    delegate.findFirst = async (a) => {
      args = a as typeof args;
      return { id: "r-1", userId: "user-1", isPrimary: true };
    };

    const service = new ResumeService();
    const result = await service.getPrimaryResume("user-1");

    assert.equal(result.id, "r-1");
    // The lookup is scoped to the user and the primary flag.
    assert.deepEqual(args?.where, { userId: "user-1", isPrimary: true });
  });

  it("returns 404 when the user has no primary resume", async () => {
    delegate.findFirst = async () => null;

    const service = new ResumeService();
    await assert.rejects(
      () => service.getPrimaryResume("user-1"),
      (error: unknown) => {
        assert.ok(error instanceof ApiError);
        assert.equal(error.statusCode, 404);
        return true;
      },
    );
  });
});

describe("ResumeService.setPrimaryResume", () => {
  it("atomically clears the old primary and promotes the new one", async () => {
    let updateManyArgs: { where: Record<string, unknown>; data: { isPrimary: boolean } } | undefined;
    let updateArgs: { where: { id: string }; data: { isPrimary: boolean } } | undefined;

    delegate.findFirst = async () => ownedResume;
    delegate.updateMany = async (a) => {
      updateManyArgs = a as typeof updateManyArgs;
      return { count: 1 };
    };
    delegate.update = async (a) => {
      updateArgs = a as typeof updateArgs;
      return { id: "r-2", isPrimary: true };
    };
    transactionHost.$transaction = async (ops) => Promise.all(ops as Promise<unknown>[]);

    const service = new ResumeService();
    const result = await service.setPrimaryResume("user-1", "r-2");

    // The old primary is cleared for the whole user in one statement...
    assert.deepEqual(updateManyArgs?.where, { userId: "user-1", isPrimary: true });
    assert.equal(updateManyArgs?.data.isPrimary, false);
    // ...and the new one is promoted in the same transaction.
    assert.deepEqual(updateArgs?.where, { id: "r-2" });
    assert.equal(updateArgs?.data.isPrimary, true);
    assert.equal(result.id, "r-2");
  });

  it("does not promote a resume owned by someone else", async () => {
    delegate.findFirst = async () => null;
    let transactionCalls = 0;
    transactionHost.$transaction = async (ops) => {
      transactionCalls += 1;
      return Promise.all(ops as Promise<unknown>[]);
    };

    const service = new ResumeService();
    await assert.rejects(
      () => service.setPrimaryResume("user-1", "r-foreign"),
      (error: unknown) => {
        assert.ok(error instanceof ApiError);
        assert.equal(error.statusCode, 404);
        return true;
      },
    );
    assert.equal(transactionCalls, 0);
  });
});