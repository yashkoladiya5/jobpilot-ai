import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { ResumeService } from "../src/services/resume.service";
import { ApiError } from "../src/utils/ApiError";

interface Delegate {
  findFirst: (args: unknown) => Promise<unknown>;
}

const delegate = prisma.resume as unknown as Delegate;
const originalFindFirst = delegate.findFirst;

afterEach(() => {
  delegate.findFirst = originalFindFirst;
});

const mockOwnedResume = () => {
  delegate.findFirst = async () => ({
    id: "resume-1",
    userId: "user-1",
    fileName: "resume.pdf",
  });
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

describe("ResumeService.checkCoverLetterGrammar", () => {
  it("does not flag grammar rules inside longer words", async () => {
    mockOwnedResume();

    const service = new ResumeService();
    const result = await service.checkCoverLetterGrammar(
      "user-1",
      "resume-1",
      "I seemed ready to support their issues and deliver the roadmap on schedule for the team.",
    );

    // "their issues" and "I seemed" contain "their is"/"i seen" as substrings
    // but are valid phrasing.
    assert.equal(result.grammarScore, 100);
    assert.deepEqual(result.issuesDetected, []);
    assert.match(result.overallFeedback, /Excellent grammar/);
  });

  it("flags real mistakes and counts words without padding artifacts", async () => {
    mockOwnedResume();

    const service = new ResumeService();
    const result = await service.checkCoverLetterGrammar(
      "user-1",
      "resume-1",
      "  Their is a gap and I seen it in the pipeline while reviewing the release plan carefully.  ",
    );

    assert.equal(result.wordCount, 17);
    assert.equal(result.grammarScore, 80);
    assert.equal(result.issuesDetected.length, 2);
    assert.match(result.overallFeedback, /reviewing the suggested corrections/);
  });

  it("flags letters over 300 words and accepts the exact boundary", async () => {
    mockOwnedResume();

    const service = new ResumeService();
    const words = (count: number) =>
      Array.from({ length: count }, (_, i) => `word${i}`).join(" ");

    const atLimit = await service.checkCoverLetterGrammar(
      "user-1",
      "resume-1",
      words(300),
    );
    assert.equal(atLimit.wordCount, 300);
    assert.equal(atLimit.issuesDetected.length, 0);

    const overLimit = await service.checkCoverLetterGrammar(
      "user-1",
      "resume-1",
      words(301),
    );
    assert.equal(overLimit.wordCount, 301);
    assert.equal(overLimit.issuesDetected.length, 1);
    assert.equal(overLimit.issuesDetected[0].type, "Style");
    assert.equal(overLimit.grammarScore, 90);
  });

  it("rejects short text and resumes owned by another user", async () => {
    mockOwnedResume();
    const service = new ResumeService();
    await expectApiError(
      () => service.checkCoverLetterGrammar("user-1", "resume-1", "Too short"),
      400,
    );

    delegate.findFirst = async () => null;
    await expectApiError(
      () =>
        service.checkCoverLetterGrammar(
          "user-1",
          "resume-1",
          "A long enough cover letter text to pass the minimum length guard.",
        ),
      404,
    );
  });
});
