import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import prisma from "../src/config/prisma";
import { ResumeService } from "../src/services/resume.service";

interface ResumeDelegate {
  count: (args: unknown) => Promise<number>;
  create: (args: unknown) => Promise<unknown>;
}

const delegate = prisma.resume as unknown as ResumeDelegate;
const originalCount = delegate.count;
const originalCreate = delegate.create;
const originalUnlink = fs.promises.unlink;

afterEach(() => {
  delegate.count = originalCount;
  delegate.create = originalCreate;
  fs.promises.unlink = originalUnlink;
});

const uploadFile = (overrides: Partial<Express.Multer.File> = {}) =>
  ({
    originalname: "resume.pdf",
    path: "/tmp/uploads/generated.pdf",
    size: 1024,
    mimetype: "application/pdf",
    ...overrides,
  }) as Express.Multer.File;

describe("ResumeService.uploadResume", () => {
  it("makes the first upload primary and sanitizes the display name", async () => {
    delegate.count = async () => 0;
    let createArgs: { data: Record<string, unknown> } | undefined;
    delegate.create = async (args) => {
      createArgs = args as typeof createArgs;
      return { id: "r-1", ...(args as { data: Record<string, unknown> }).data };
    };

    const service = new ResumeService();
    const result = (await service.uploadResume(
      "user-1",
      uploadFile({ originalname: "  My\u0000\n Resume.pdf  " }),
    )) as { id: string };

    assert.equal(result.id, "r-1");
    assert.deepEqual(createArgs?.data, {
      userId: "user-1",
      fileName: "My Resume.pdf",
      filePath: "/tmp/uploads/generated.pdf",
      fileSize: 1024,
      mimeType: "application/pdf",
      isPrimary: true,
    });
  });

  it("leaves later uploads non-primary and falls back when the name is unusable", async () => {
    delegate.count = async () => 2;
    let createArgs: { data: Record<string, unknown> } | undefined;
    delegate.create = async (args) => {
      createArgs = args as typeof createArgs;
      return { id: "r-2" };
    };

    const service = new ResumeService();
    await service.uploadResume(
      "user-1",
      uploadFile({ originalname: "\u0001\u0002 .pdf" }),
    );

    assert.equal(createArgs?.data.fileName, ".pdf");
    assert.equal(createArgs?.data.isPrimary, false);

    await service.uploadResume("user-1", uploadFile({ originalname: "   " }));
    assert.equal(createArgs?.data.fileName, "resume");

    const longName = `${"a".repeat(400)}.pdf`;
    await service.uploadResume("user-1", uploadFile({ originalname: longName }));
    assert.equal((createArgs?.data.fileName as string).length, 255);

    await service.uploadResume(
      "user-1",
      uploadFile({ originalname: "cv\u0085\u009b.pdf" }),
    );
    assert.equal(createArgs?.data.fileName, "cv.pdf");
  });

  it("removes the stored upload when the database insert fails", async () => {
    const unlinked: string[] = [];
    delegate.count = async () => 1;
    delegate.create = async () => {
      throw new Error("db write failed");
    };
    fs.promises.unlink = async (path) => {
      unlinked.push(String(path));
    };

    const service = new ResumeService();
    await assert.rejects(
      () => service.uploadResume("user-1", uploadFile()),
      /db write failed/,
    );
    assert.deepEqual(unlinked, ["/tmp/uploads/generated.pdf"]);
  });
});
