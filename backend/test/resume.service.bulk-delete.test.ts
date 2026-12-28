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

const delegate = prisma.resume as unknown as ResumeDelegate;
const originalFindMany = delegate.findMany;
const originalDeleteMany = delegate.deleteMany;
const originalUnlink = fs.promises.unlink;

afterEach(() => {
  delegate.findMany = originalFindMany;
  delegate.deleteMany = originalDeleteMany;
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
});