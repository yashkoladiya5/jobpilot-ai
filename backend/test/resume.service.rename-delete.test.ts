import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import prisma from "../src/config/prisma";
import { ResumeService } from "../src/services/resume.service";
import { ApiError } from "../src/utils/ApiError";

interface ResumeDelegate {
  findFirst: (args: unknown) => Promise<unknown>;
  update: (args: unknown) => Promise<unknown>;
  delete: (args: unknown) => Promise<unknown>;
}

interface TransactionCallbackHost {
  $transaction: (callback: (tx: unknown) => Promise<unknown>) => Promise<unknown>;
}

const delegate = prisma.resume as unknown as ResumeDelegate;
const transactionHost = prisma as unknown as TransactionCallbackHost;
const originalFindFirst = delegate.findFirst;
const originalUpdate = delegate.update;
const originalDelete = delegate.delete;
const originalTransaction = transactionHost.$transaction;
const originalUnlink = fs.promises.unlink;

afterEach(() => {
  delegate.findFirst = originalFindFirst;
  delegate.update = originalUpdate;
  delegate.delete = originalDelete;
  transactionHost.$transaction = originalTransaction;
  fs.promises.unlink = originalUnlink;
});

describe("ResumeService.renameResume", () => {
  it("renames an owned resume", async () => {
    let args: { where: { id: string }; data: { fileName: string } } | undefined;
    delegate.findFirst = async () => ({ id: "r-1", userId: "user-1", fileName: "old.pdf" });
    delegate.update = async (a) => {
      args = a as typeof args;
      return { id: "r-1", fileName: "new.pdf" };
    };

    const service = new ResumeService();
    const result = await service.renameResume("user-1", "r-1", "new.pdf");

    assert.deepEqual(args?.where, { id: "r-1" });
    assert.equal(args?.data.fileName, "new.pdf");
    assert.equal(result.fileName, "new.pdf");
  });

  it("does not rename a resume owned by someone else", async () => {
    delegate.findFirst = async () => null;
    let updated = false;
    delegate.update = async () => {
      updated = true;
      return {};
    };

    const service = new ResumeService();
    await assert.rejects(
      () => service.renameResume("user-1", "r-foreign", "new.pdf"),
      (error: unknown) => {
        assert.ok(error instanceof ApiError);
        assert.equal(error.statusCode, 404);
        return true;
      },
    );
    assert.equal(updated, false);
  });
});

describe("ResumeService.deleteResume", () => {
  it("deletes the row and promotes the newest remaining resume when the primary goes", async () => {
    const unlinked: string[] = [];
    fs.promises.unlink = async (path) => {
      unlinked.push(String(path));
    };

    delegate.findFirst = async () => ({
      id: "r-1",
      userId: "user-1",
      filePath: "/tmp/primary.pdf",
      isPrimary: true,
    });

    const txCalls: string[] = [];
    transactionHost.$transaction = async (callback) => {
      const tx = {
        resume: {
          delete: async (a: unknown) => {
            txCalls.push(`delete:${(a as { where: { id: string } }).where.id}`);
            return {};
          },
          findFirst: async (a: unknown) => {
            txCalls.push(`promote-lookup:${JSON.stringify((a as { where: Record<string, unknown> }).where)}`);
            return { id: "r-2", userId: "user-1", createdAt: new Date() };
          },
          update: async (a: unknown) => {
            const record = a as { where: { id: string }; data: { isPrimary: boolean } };
            txCalls.push(`promote:${record.where.id}:${record.data.isPrimary}`);
            return {};
          },
        },
      };
      return callback(tx);
    };

    const service = new ResumeService();
    await service.deleteResume("user-1", "r-1");

    assert.deepEqual(unlinked, ["/tmp/primary.pdf"]);
    assert.deepEqual(txCalls, [
      "delete:r-1",
      // The promotion lookup is scoped to the user, newest first.
      'promote-lookup:{"userId":"user-1"}',
      "promote:r-2:true",
    ]);
  });

  it("skips promotion when a non-primary resume is deleted", async () => {
    fs.promises.unlink = async () => undefined;

    delegate.findFirst = async () => ({
      id: "r-3",
      userId: "user-1",
      filePath: "/tmp/other.pdf",
      isPrimary: false,
    });

    const txCalls: string[] = [];
    transactionHost.$transaction = async (callback) => {
      const tx = {
        resume: {
          delete: async (a: unknown) => {
            txCalls.push(`delete:${(a as { where: { id: string } }).where.id}`);
            return {};
          },
          findFirst: async () => {
            txCalls.push("promote-lookup");
            return null;
          },
          update: async () => {
            txCalls.push("promote");
            return {};
          },
        },
      };
      return callback(tx);
    };

    const service = new ResumeService();
    await service.deleteResume("user-1", "r-3");

    assert.deepEqual(txCalls, ["delete:r-3"]);
  });

  it("keeps the file on disk when the delete transaction fails", async () => {
    const unlinked: string[] = [];
    fs.promises.unlink = async (path) => {
      unlinked.push(String(path));
    };
    delegate.findFirst = async () => ({
      id: "r-1",
      userId: "user-1",
      filePath: "/tmp/keep.pdf",
      isPrimary: false,
    });
    transactionHost.$transaction = async () => {
      throw new Error("db unavailable");
    };

    const service = new ResumeService();
    await assert.rejects(
      () => service.deleteResume("user-1", "r-1"),
      /db unavailable/,
    );
    // The row still exists, so its file must not have been removed first.
    assert.deepEqual(unlinked, []);
  });

  it("keeps the file when promotion fails inside the delete transaction", async () => {
    const unlinked: string[] = [];
    fs.promises.unlink = async (path) => {
      unlinked.push(String(path));
    };
    delegate.findFirst = async () => ({
      id: "r-1",
      userId: "user-1",
      filePath: "/tmp/keep.pdf",
      isPrimary: true,
    });
    transactionHost.$transaction = async (callback) =>
      callback({
        resume: {
          delete: async () => ({}),
          findFirst: async () => ({ id: "r-2", userId: "user-1" }),
          update: async () => {
            throw new Error("promotion failed");
          },
        },
      });

    const service = new ResumeService();
    await assert.rejects(
      () => service.deleteResume("user-1", "r-1"),
      /promotion failed/,
    );
    assert.deepEqual(unlinked, []);
  });

  it("tolerates a missing file and still deletes the row", async () => {
    fs.promises.unlink = async () => {
      throw new Error("ENOENT");
    };

    delegate.findFirst = async () => ({
      id: "r-1",
      userId: "user-1",
      filePath: "/tmp/gone.pdf",
      isPrimary: false,
    });

    let deleted = false;
    transactionHost.$transaction = async (callback) =>
      callback({
        resume: {
          delete: async () => {
            deleted = true;
            return {};
          },
          findFirst: async () => null,
          update: async () => ({}),
        },
      });

    const service = new ResumeService();
    await service.deleteResume("user-1", "r-1");
    assert.equal(deleted, true);
  });
});