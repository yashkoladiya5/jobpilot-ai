import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, rm } from "fs/promises";
import { tmpdir } from "os";
import path from "path";
import { deleteFileSafely, fileExists } from "../src/utils/fs";

describe("Filesystem guard helpers", () => {
  const withTempDir = async (run: (dir: string) => Promise<void>): Promise<void> => {
    const dir = await mkdtemp(path.join(tmpdir(), "jobpilot-fs-"));
    try {
      await run(dir);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  };

  it("fileExists reports regular files only", async () => {
    await withTempDir(async (dir) => {
      const filePath = path.join(dir, "resume.txt");
      await writeFile(filePath, "content");
      assert.equal(await fileExists(filePath), true);
      assert.equal(await fileExists(dir), false);
      assert.equal(await fileExists(path.join(dir, "missing.txt")), false);
      assert.equal(await fileExists(""), false);
    });
  });

  it("deleteFileSafely removes files and swallows missing paths", async () => {
    await withTempDir(async (dir) => {
      const filePath = path.join(dir, "temp.txt");
      await writeFile(filePath, "content");
      assert.equal(await deleteFileSafely(filePath), true);
      assert.equal(await fileExists(filePath), false);
      assert.equal(await deleteFileSafely(filePath), false);
      assert.equal(await deleteFileSafely(""), false);
    });
  });

});