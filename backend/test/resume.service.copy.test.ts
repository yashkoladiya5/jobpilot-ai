import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import prisma from "../src/config/prisma";
import { ResumeService } from "../src/services/resume.service";
import { ApiError } from "../src/utils/ApiError";

interface ResumeDelegate {
  findFirst: (args: unknown) => Promise<unknown>;
  create: (args: unknown) => Promise<unknown>;
}

const delegate = prisma.resume as unknown as ResumeDelegate;
const originalFindFirst = delegate.findFirst;
const originalCreate = delegate.create;
const originalCopyFile = fs.promises.copyFile;
const originalUnlink = fs.promises.unlink;

afterEach(() => {
  delegate.findFirst = originalFindFirst;
  delegate.create = originalCreate;
  fs.promises.copyFile = originalCopyFile;
  fs.promises.unlink = originalUnlink;
});

const ownedResume = {
  id: "r-1",
  userId: "user-1",
  fileName: "resume.pdf",
  filePath: "/tmp/resume.pdf",
  fileSize: 1234,
  mimeType: "application/pdf",
};

describe("ResumeService.duplicateResume and cloneResume", () => {
  it("copies the file with a copy suffix and prefixes the name", async () => {
    const copied: [string, string][] = [];
    fs.promises.copyFile = async (from, to) => {
      copied.push([String(from), String(to)]);
    };
    delegate.findFirst = async () => ownedResume;
    let args: { data: Record<string, unknown> } | undefined;
    delegate.create = async (a) => {
      args = a as typeof args;
      return { id: "r-2" };
    };

    const service = new ResumeService();
    await service.duplicateResume("user-1", "r-1");

    assert.equal(copied.length, 1);
    assert.equal(copied[0][0], "/tmp/resume.pdf");
    assert.match(copied[0][1], /^\/tmp\/resume\.pdf_copy_\d+$/);
    assert.equal(args?.data.fileName, "Copy of resume.pdf");
    assert.equal(args?.data.filePath, copied[0][1]);
    assert.equal(args?.data.fileSize, 1234);
    assert.equal(args?.data.mimeType, "application/pdf");
    assert.equal(args?.data.isPrimary, false);
    assert.equal(args?.data.userId, "user-1");
  });

  it("clones with a clone suffix and a suffixed name", async () => {
    const copied: [string, string][] = [];
    fs.promises.copyFile = async (from, to) => {
      copied.push([String(from), String(to)]);
    };
    delegate.findFirst = async () => ownedResume;
    let args: { data: Record<string, unknown> } | undefined;
    delegate.create = async (a) => {
      args = a as typeof args;
      return { id: "r-3" };
    };

    const service = new ResumeService();
    await service.cloneResume("user-1", "r-1");

    assert.match(copied[0][1], /^\/tmp\/resume\.pdf_clone_\d+$/);
    assert.equal(args?.data.fileName, "resume.pdf (Clone)");
  });

  it("fails with a 500 when the file copy fails", async () => {
    fs.promises.copyFile = async () => {
      throw new Error("EACCES");
    };
    delegate.findFirst = async () => ownedResume;
    let created = false;
    delegate.create = async () => {
      created = true;
      return {};
    };

    const service = new ResumeService();
    await assert.rejects(
      () => service.duplicateResume("user-1", "r-1"),
      (error: unknown) => {
        assert.ok(error instanceof ApiError);
        assert.equal(error.statusCode, 500);
        return true;
      },
    );
    assert.equal(created, false);
  });

  it("removes the copied file when the record create fails", async () => {
    const unlinked: string[] = [];
    fs.promises.copyFile = async () => undefined;
    fs.promises.unlink = async (path) => {
      unlinked.push(String(path));
    };
    delegate.findFirst = async () => ownedResume;
    delegate.create = async () => {
      throw new Error("db write failed");
    };

    const service = new ResumeService();
    await assert.rejects(
      () => service.duplicateResume("user-1", "r-1"),
      /db write failed/,
    );
    // The orphaned copy is cleaned up instead of leaking storage.
    assert.equal(unlinked.length, 1);
    assert.match(unlinked[0], /^\/tmp\/resume\.pdf_copy_\d+$/);
  });

  it("still surfaces the database error when cleanup unlink also fails", async () => {
    fs.promises.copyFile = async () => undefined;
    fs.promises.unlink = async () => {
      throw new Error("EBUSY");
    };
    delegate.findFirst = async () => ownedResume;
    delegate.create = async () => {
      throw new Error("db write failed");
    };

    const service = new ResumeService();
    await assert.rejects(
      () => service.duplicateResume("user-1", "r-1"),
      /db write failed/,
    );
  });

  it("does not copy a resume owned by someone else", async () => {
    let copied = false;
    fs.promises.copyFile = async () => {
      copied = true;
    };
    delegate.findFirst = async () => null;

    const service = new ResumeService();
    await assert.rejects(
      () => service.cloneResume("user-1", "r-foreign"),
      (error: unknown) => {
        assert.ok(error instanceof ApiError);
        assert.equal(error.statusCode, 404);
        return true;
      },
    );
    assert.equal(copied, false);
  });

  it("reports a clone-specific failure when the file copy fails", async () => {
    fs.promises.copyFile = async () => {
      throw new Error("ENOSPC");
    };
    delegate.findFirst = async () => ownedResume;

    const service = new ResumeService();
    await assert.rejects(
      () => service.cloneResume("user-1", "r-1"),
      (error: unknown) => {
        assert.ok(error instanceof ApiError);
        assert.equal(error.statusCode, 500);
        assert.match(error.message, /Failed to clone resume file/);
        return true;
      },
    );
  });

  it("removes the cloned file when the record create fails", async () => {
    const unlinked: string[] = [];
    fs.promises.copyFile = async () => undefined;
    fs.promises.unlink = async (path) => {
      unlinked.push(String(path));
    };
    delegate.findFirst = async () => ownedResume;
    delegate.create = async () => {
      throw new Error("db write failed");
    };

    const service = new ResumeService();
    await assert.rejects(
      () => service.cloneResume("user-1", "r-1"),
      /db write failed/,
    );
    assert.equal(unlinked.length, 1);
    assert.match(unlinked[0], /\/tmp\/resume\.pdf_clone_\d+$/);
  });
});