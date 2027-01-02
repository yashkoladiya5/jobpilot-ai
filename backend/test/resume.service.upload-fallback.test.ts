import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { ResumeService } from "../src/services/resume.service";

interface ResumeDelegate {
  count: (args: unknown) => Promise<number>;
  create: (args: unknown) => Promise<unknown>;
}

const delegate = prisma.resume as unknown as ResumeDelegate;
const originalCount = delegate.count;
const originalCreate = delegate.create;

afterEach(() => {
  delegate.count = originalCount;
  delegate.create = originalCreate;
});

const captureName = async (originalname: string): Promise<string> => {
  delegate.count = async () => 0;
  let name = "";
  delegate.create = async (args) => {
    name = String((args as { data: { fileName: string } }).data.fileName);
    return { id: "r-1" };
  };
  await new ResumeService().uploadResume("user-1", {
    originalname,
    path: "/tmp/uploads/generated.pdf",
    size: 1024,
    mimetype: "application/pdf",
  } as Express.Multer.File);
  return name;
};

describe("ResumeService upload display name fallback", () => {
  it("falls back to resume when only control characters and space remain", async () => {
    assert.equal(await captureName("\u0000\u0085\u009f   "), "resume");
    assert.equal(await captureName("\t\r\n"), "resume");
  });

  it("falls back to resume for an empty original name", async () => {
    assert.equal(await captureName(""), "resume");
  });

  it("keeps a valid short name unchanged", async () => {
    assert.equal(await captureName("my-cv.pdf"), "my-cv.pdf");
  });
});
