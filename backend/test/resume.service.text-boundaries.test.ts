import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { ResumeService } from "../src/services/resume.service";
import { ApiError } from "../src/utils/ApiError";

interface Delegate {
  findFirst: (args: unknown) => Promise<unknown>;
  findUnique: (args: unknown) => Promise<unknown>;
}

const delegate = prisma.resume as unknown as Delegate;
const originalFindFirst = delegate.findFirst;
const originalFindUnique = delegate.findUnique;

afterEach(() => {
  delegate.findFirst = originalFindFirst;
  delegate.findUnique = originalFindUnique;
});

const mockOwned = () => {
  delegate.findFirst = async () => ({
    id: "resume-1",
    userId: "user-1",
    fileName: "resume.pdf",
  });
  delegate.findUnique = async () => ({ id: "resume-1", userId: "user-1" });
};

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

describe("ResumeService text length boundaries", () => {
  it("accepts 50 characters and rejects 49 (ignoring padding) for keyword reports", async () => {
    mockOwned();
    const service = new ResumeService();

    const fifty = `  ${"a".repeat(50)}  `;
    const fortyNine = `  ${"a".repeat(49)}  `;

    const missingOk = await service.analyzeMissingKeywords("user-1", "resume-1", fifty);
    assert.equal(missingOk.matchPercentage, 100);
    await expectApiError(
      () => service.analyzeMissingKeywords("user-1", "resume-1", fortyNine),
      400,
    );

    const matchOk = await service.matchResumeKeywords("user-1", "resume-1", fifty);
    assert.equal(matchOk.matchPercentage, 100);
    await expectApiError(
      () => service.matchResumeKeywords("user-1", "resume-1", fortyNine),
      400,
    );
  });

  it("accepts 50 characters and rejects 49 for cover-letter grammar", async () => {
    mockOwned();
    const service = new ResumeService();

    const fifty = `  ${"a".repeat(50)}  `;
    const fortyNine = `  ${"a".repeat(49)}  `;

    const ok = await service.checkCoverLetterGrammar("user-1", "resume-1", fifty);
    assert.equal(ok.grammarScore, 100);
    await expectApiError(
      () => service.checkCoverLetterGrammar("user-1", "resume-1", fortyNine),
      400,
    );
  });

  it("accepts 20 characters and rejects 19 for tone analysis", async () => {
    mockOwned();
    const service = new ResumeService();

    const twenty = `  ${"was reviewed by team"}  `;
    const nineteen = `  ${"was reviewed by tea"}  `;

    const ok = await service.analyzeTone("user-1", "resume-1", twenty);
    assert.equal(ok.primaryTone, "Neutral");
    await expectApiError(
      () => service.analyzeTone("user-1", "resume-1", nineteen),
      400,
    );
  });
});
