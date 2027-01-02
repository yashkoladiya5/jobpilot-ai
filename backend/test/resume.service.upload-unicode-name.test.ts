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

const uploadFile = (originalname: string) =>
  ({
    originalname,
    path: "/tmp/uploads/generated.pdf",
    size: 1024,
    mimetype: "application/pdf",
  }) as Express.Multer.File;

const captureName = async (originalname: string): Promise<string> => {
  delegate.count = async () => 0;
  let name = "";
  delegate.create = async (args) => {
    name = String((args as { data: { fileName: string } }).data.fileName);
    return { id: "r-1" };
  };
  await new ResumeService().uploadResume("user-1", uploadFile(originalname));
  return name;
};

describe("ResumeService upload display name code-point bounds", () => {
  it("truncates on a code-point boundary without lone surrogates", async () => {
    const name = await captureName(`a${"😀".repeat(300)}`);
    assert.equal(Array.from(name).length, 255);
    assert.equal(
      /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(
        name,
      ),
      false,
    );
  });

  it("keeps a name that is exactly 255 code points", async () => {
    const name = await captureName("b".repeat(255));
    assert.equal(name, "b".repeat(255));
  });

  it("drops the last code point when the name is 256 code points", async () => {
    const name = await captureName("c".repeat(256));
    assert.equal(name.length, 255);
    assert.equal(name, "c".repeat(255));
  });
});
