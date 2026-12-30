import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { readTextFileSafely, readTextFileOrThrow } from "../src/utils/fs";
import { ApiError } from "../src/utils/ApiError";

const withTempDir = async (
  run: (dir: string) => Promise<void>,
): Promise<void> => {
  const dir = await mkdtemp(path.join(tmpdir(), "jobpilot-fs-utils-"));
  try {
    await run(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
};

describe("FS Utilities Unit Tests", () => {
  const packageJsonPath = path.resolve(__dirname, "../package.json");
  const nonexistentPath = path.resolve(__dirname, "../nonexistent-file.xyz");

  it("readTextFileSafely returns file content when file exists", async () => {
    const content = await readTextFileSafely(packageJsonPath, "fallback");
    assert.ok(typeof content === "string");
    assert.ok(content.includes("jobpilot-ai-backend"));
  });

  it("readTextFileSafely returns fallback value when file does not exist", async () => {
    const fallback = { fallback: true };
    const result = await readTextFileSafely(nonexistentPath, fallback);
    assert.deepEqual(result, fallback);
  });

  it("readTextFileOrThrow reads existing file successfully", async () => {
    const content = await readTextFileOrThrow(packageJsonPath, "Cannot read file");
    assert.ok(content.includes("jobpilot-ai-backend"));
  });

  it("readTextFileOrThrow throws 400 ApiError on missing file", async () => {
    await assert.rejects(
      async () => {
        await readTextFileOrThrow(nonexistentPath, "File could not be found");
      },
      (err: unknown) => err instanceof ApiError && err.statusCode === 400 && err.message === "File could not be found"
    );
  });

  it("strips a leading UTF-8 BOM for both readers", async () => {
    await withTempDir(async (dir) => {
      const filePath = path.join(dir, "bom.txt");
      await writeFile(filePath, "\uFEFFhello world", "utf-8");

      assert.equal(await readTextFileSafely(filePath, "fallback"), "hello world");
      assert.equal(await readTextFileOrThrow(filePath, "Cannot read"), "hello world");
    });
  });

  it("enforces the optional maximum file size", async () => {
    await withTempDir(async (dir) => {
      const filePath = path.join(dir, "ten-bytes.txt");
      await writeFile(filePath, "0123456789", "utf-8");

      assert.equal(await readTextFileSafely(filePath, "fallback", 5), "fallback");
      // A file equal to the limit is allowed.
      assert.equal(await readTextFileSafely(filePath, "fallback", 10), "0123456789");
      assert.equal(await readTextFileSafely(filePath, "fallback", 0), "fallback");

      await assert.rejects(
        () => readTextFileOrThrow(filePath, "File is too large", 5),
        (err: unknown) =>
          err instanceof ApiError &&
          err.statusCode === 400 &&
          err.message === "File is too large",
      );
    });
  });

  it("rejects invalid size limits and non-regular paths", async () => {
    await withTempDir(async (dir) => {
      const filePath = path.join(dir, "small.txt");
      await writeFile(filePath, "ok", "utf-8");

      assert.equal(
        await readTextFileSafely(filePath, "fallback", Number.NaN),
        "fallback",
      );
      assert.equal(await readTextFileSafely(filePath, "fallback", -1), "fallback");
      await assert.rejects(
        () => readTextFileOrThrow(filePath, "Bad limit", Number.NaN),
        (err: unknown) =>
          err instanceof ApiError &&
          err.statusCode === 400 &&
          err.message === "Bad limit",
      );
      // Directories and empty paths are not readable text files.
      assert.equal(await readTextFileSafely(dir, "fallback"), "fallback");
      assert.equal(await readTextFileSafely("", "fallback"), "fallback");
    });
  });
});
