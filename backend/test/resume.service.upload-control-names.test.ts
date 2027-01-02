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

describe("ResumeService upload display name control characters", () => {
  it("strips the C1 range as well as C0 and DEL", async () => {
    assert.equal(await captureName("cv\u0080\u009f.pdf"), "cv.pdf");
    assert.equal(await captureName("cv\u007f.pdf"), "cv.pdf");
    assert.equal(await captureName("cv\t\r\n.pdf"), "cv.pdf");
  });

  it("preserves unicode letters and punctuation", async () => {
    assert.equal(await captureName("Résumé (final).pdf"), "Résumé (final).pdf");
  });

  it("trims surrounding spaces after stripping control bytes", async () => {
    assert.equal(await captureName("  \u0085 cv.pdf \t "), "cv.pdf");
  });
});
