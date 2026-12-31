import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { ResumeService } from "../src/services/resume.service";
import { ApiError } from "../src/utils/ApiError";

interface Delegate {
  findUnique: (args: unknown) => Promise<unknown>;
  findFirst: (args: unknown) => Promise<unknown>;
}

const delegate = prisma.resume as unknown as Delegate;
const originalFindUnique = delegate.findUnique;
const originalFindFirst = delegate.findFirst;

afterEach(() => {
  delegate.findUnique = originalFindUnique;
  delegate.findFirst = originalFindFirst;
});

const words = (count: number) =>
  Array.from({ length: count }, (_, i) => `word${i}`).join(" ");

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

describe("ResumeService.calculateGrammarScore word counting", () => {
  it("does not count leading or trailing padding as extra words", async () => {
    delegate.findUnique = async () => ({ id: "resume-1", userId: "user-1" });

    const service = new ResumeService();
    const result = await service.calculateGrammarScore(
      "user-1",
      "resume-1",
      `   ${words(99)}   `,
    );

    // Exactly 99 words still triggers the under-100-word deduction; the old
    // raw split counted the padding as two extra words and awarded 100.
    assert.equal(result.grammarScore, 80);
    assert.ok(result.suggestions.some((s) => s.includes("very brief")));
  });

  it("treats non-string document text as invalid input rather than crashing", async () => {
    delegate.findUnique = async () => ({ id: "resume-1", userId: "user-1" });

    const service = new ResumeService();
    await expectApiError(
      () => service.calculateGrammarScore("user-1", "resume-1", 42 as unknown as string),
      400,
    );
  });
});

describe("ResumeService.checkCoverLetterGrammar input guard", () => {
  it("rejects non-string cover letter text with a 400", async () => {
    delegate.findFirst = async () => ({
      id: "resume-1",
      userId: "user-1",
      fileName: "resume.pdf",
    });

    const service = new ResumeService();
    for (const bad of [42, { text: "x".repeat(60) }, null]) {
      await expectApiError(
        () =>
          service.checkCoverLetterGrammar(
            "user-1",
            "resume-1",
            bad as unknown as string,
          ),
        400,
      );
    }
  });
});
