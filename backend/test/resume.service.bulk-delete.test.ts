import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import prisma from "../src/config/prisma";
import { ResumeService } from "../src/services/resume.service";
import { ApiError } from "../src/utils/ApiError";

interface ResumeDelegate {
  findMany: (args: unknown) => Promise<unknown[]>;
  deleteMany: (args: unknown) => Promise<{ count: number }>;
}

interface TransactionHost {
  $transaction: (callback: (tx: unknown) => Promise<unknown>) => Promise<unknown>;
}

const delegate = prisma.resume as unknown as ResumeDelegate;
const transactionHost = prisma as unknown as TransactionHost;
const originalFindMany = delegate.findMany;
const originalDeleteMany = delegate.deleteMany;
const originalTransaction = transactionHost.$transaction;
const originalUnlink = fs.promises.unlink;

afterEach(() => {
  delegate.findMany = originalFindMany;
  delegate.deleteMany = originalDeleteMany;
  transactionHost.$transaction = originalTransaction;
  fs.promises.unlink = originalUnlink;
});

describe("ResumeService.bulkDeleteResumes", () => {
  it("deletes every matching row in one statement and unlinks the files", async () => {
    let deleteArgs: { where: { id: { in: string[] }; userId: string } } | undefined;
    const unlinked: string[] = [];

    delegate.findMany = async () => [
      { id: "r-1", filePath: "/tmp/a.pdf" },
      { id: "r-2", filePath: "/tmp/b.pdf" },
    ];
    delegate.deleteMany = async (args) => {
      deleteArgs = args as typeof deleteArgs;
      return { count: 2 };
    };
    fs.promises.unlink = async (path) => {
      unlinked.push(String(path));
    };

    const service = new ResumeService();
    const result = await service.bulkDeleteResumes("user-1", ["r-1", "r-2"]);

    // One deleteMany for the whole set, scoped to the owner.
    assert.deepEqual(deleteArgs?.where.id.in, ["r-1", "r-2"]);
    assert.equal(deleteArgs?.where.userId, "user-1");
    assert.equal(result.count, 2);
    assert.match(result.message, /Successfully deleted 2 resumes/);
    // Both files cleaned up without a sequential await per row.
    assert.deepEqual(unlinked.sort(), ["/tmp/a.pdf", "/tmp/b.pdf"]);
  });

  it("tolerates missing files and still reports the deleted count", async () => {
    delegate.findMany = async () => [{ id: "r-1", filePath: "/tmp/gone.pdf" }];
    delegate.deleteMany = async () => ({ count: 1 });
    fs.promises.unlink = async () => {
      throw new Error("ENOENT");
    };

    const service = new ResumeService();
    const result = await service.bulkDeleteResumes("user-1", ["r-1"]);

    assert.equal(result.count, 1);
  });

  it("returns zero without deleting when nothing matches", async () => {
    let deleted = false;
    delegate.findMany = async () => [];
    delegate.deleteMany = async () => {
      deleted = true;
      return { count: 0 };
    };

    const service = new ResumeService();
    const result = await service.bulkDeleteResumes("user-1", ["r-missing"]);

    assert.equal(result.count, 0);
    assert.match(result.message, /No matching resumes/);
    assert.equal(deleted, false);
  });

  it("rejects non-array and non-string id lists before touching the database", async () => {
    let queried = false;
    delegate.findMany = async () => {
      queried = true;
      return [];
    };
    delegate.deleteMany = async () => {
      queried = true;
      return { count: 0 };
    };

    const service = new ResumeService();
    for (const bad of ["r-1", 42, null, { id: "r-1" }, ["r-1", 2]]) {
      await assert.rejects(
        () => service.bulkDeleteResumes("user-1", bad as unknown as string[]),
        (error: unknown) => {
          assert.ok(error instanceof ApiError);
          assert.equal(error.statusCode, 400);
          return true;
        },
        `ids=${JSON.stringify(bad)} should be rejected`,
      );
    }
    assert.equal(queried, false);
  });

  it("rejects an empty id list before touching the database", async () => {
    let queried = false;
    delegate.findMany = async () => {
      queried = true;
      return [];
    };

    const service = new ResumeService();
    await assert.rejects(
      () => service.bulkDeleteResumes("user-1", []),
      (error: unknown) => {
        assert.ok(error instanceof ApiError);
        assert.equal(error.statusCode, 400);
        return true;
      },
    );
    assert.equal(queried, false);
  });

  it("leaves files on disk when the database delete fails", async () => {
    const unlinked: string[] = [];
    delegate.findMany = async () => [
      { id: "r-1", filePath: "/tmp/a.pdf", isPrimary: false },
    ];
    delegate.deleteMany = async () => {
      throw new Error("db unavailable");
    };
    fs.promises.unlink = async (path) => {
      unlinked.push(String(path));
    };

    const service = new ResumeService();
    await assert.rejects(
      () => service.bulkDeleteResumes("user-1", ["r-1"]),
      /db unavailable/,
    );
    assert.deepEqual(unlinked, []);
  });

  it("promotes the newest remaining resume when the primary is bulk deleted", async () => {
    const unlinked: string[] = [];
    const txCalls: unknown[] = [];
    delegate.findMany = async () => [
      { id: "r-1", filePath: "/tmp/a.pdf", isPrimary: true },
      { id: "r-2", filePath: "/tmp/b.pdf", isPrimary: false },
    ];
    delegate.deleteMany = async () => {
      throw new Error("direct deleteMany should not run for primary deletes");
    };
    transactionHost.$transaction = async (callback) =>
      callback({
        resume: {
          deleteMany: async (args: unknown) => {
            txCalls.push(args);
            return { count: 2 };
          },
          findFirst: async (args: unknown) => {
            txCalls.push(args);
            return { id: "r-3", userId: "user-1" };
          },
          update: async (args: unknown) => {
            txCalls.push(args);
            return {};
          },
        },
      });
    fs.promises.unlink = async (path) => {
      unlinked.push(String(path));
    };

    const service = new ResumeService();
    const result = await service.bulkDeleteResumes("user-1", ["r-1", "r-2"]);

    assert.equal(result.count, 2);
    assert.deepEqual(txCalls, [
      { where: { id: { in: ["r-1", "r-2"] }, userId: "user-1" } },
      { where: { userId: "user-1" }, orderBy: { createdAt: "desc" } },
      { where: { id: "r-3" }, data: { isPrimary: true } },
    ]);
    assert.deepEqual(unlinked.sort(), ["/tmp/a.pdf", "/tmp/b.pdf"]);
  });

  it("deletes a primary resume without promoting when no resumes remain", async () => {
    let updated = false;
    delegate.findMany = async () => [
      { id: "r-1", filePath: "/tmp/a.pdf", isPrimary: true },
    ];
    transactionHost.$transaction = async (callback) =>
      callback({
        resume: {
          deleteMany: async () => ({ count: 1 }),
          findFirst: async () => null,
          update: async () => {
            updated = true;
            return {};
          },
        },
      });
    fs.promises.unlink = async () => undefined;

    const service = new ResumeService();
    const result = await service.bulkDeleteResumes("user-1", ["r-1"]);

    assert.equal(result.count, 1);
    assert.equal(updated, false);
  });
});