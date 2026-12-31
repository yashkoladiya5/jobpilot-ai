import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { ResumeService } from "../src/services/resume.service";
import { ApiError } from "../src/utils/ApiError";

interface Delegate {
  findUnique: (args: unknown) => Promise<unknown>;
}

const delegate = prisma.resume as unknown as Delegate;
const originalFindUnique = delegate.findUnique;

afterEach(() => {
  delegate.findUnique = originalFindUnique;
});

const expectApiError = async (
  run: () => Promise<unknown>,
  statusCode: number,
): Promise<void> => {
  await assert.rejects(run, (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.statusCode, statusCode);
    return true;
  });
};

describe("ResumeService.analyzeKeywordGap malformed inputs", () => {
  it("ignores non-string keyword entries instead of crashing on trim", async () => {
    delegate.findUnique = async () => ({ id: "resume-1", userId: "user-1" });

    const service = new ResumeService();
    const result = await service.analyzeKeywordGap(
      "user-1",
      "resume-1",
      "Built TypeScript services with Docker.",
      [
        "TypeScript",
        null,
        42,
        { keyword: "SQL" },
        undefined,
        "Docker",
      ] as unknown as string[],
    );

    // Only the two string entries are analyzed; malformed values are skipped.
    assert.equal(result.keywordsChecked, 2);
    assert.equal(result.coveragePercent, 100);
    assert.deepEqual(
      result.covered.map((entry) => entry.keyword),
      ["TypeScript", "Docker"],
    );
    assert.deepEqual(result.missing, []);
  });

  it("rejects non-string document text with a 400 before regex work", async () => {
    delegate.findUnique = async () => ({ id: "resume-1", userId: "user-1" });

    const service = new ResumeService();
    for (const bad of [42, { text: "TypeScript" }, null, undefined]) {
      await expectApiError(
        () =>
          service.analyzeKeywordGap(
            "user-1",
            "resume-1",
            bad as unknown as string,
            ["TypeScript"],
          ),
        400,
      );
    }
  });
});
