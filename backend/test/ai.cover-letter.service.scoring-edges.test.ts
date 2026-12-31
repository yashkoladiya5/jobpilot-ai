import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { CoverLetterService } from "../src/services/ai/cover-letter.service";

interface Delegate {
  findFirst: (args: unknown) => Promise<unknown>;
}

const delegate = prisma.coverLetter as unknown as Delegate;
const originalFindFirst = delegate.findFirst;

afterEach(() => {
  delegate.findFirst = originalFindFirst;
});

const letter = (text: string, overrides: Record<string, unknown> = {}) => ({
  id: "cl-1",
  userId: "user-1",
  status: "COMPLETED",
  tone: "professional",
  coverLetterText: text,
  jobDescription: null,
  jobId: null,
  ...overrides,
});

const mockLetter = (text: string, overrides: Record<string, unknown> = {}) => {
  delegate.findFirst = async () => letter(text, overrides);
};

describe("CoverLetterService specificity edge guidance", () => {
  it("asks for a metric when a letter is not a template but lacks specifics", async () => {
    mockLetter("I enjoy building reliable systems and collaborating with thoughtful teams.");

    const service = new CoverLetterService();
    const result = await service.scoreLetterSpecificity("user-1", "cl-1");

    assert.deepEqual(result.genericPhrasesFound, []);
    assert.equal(result.grade, "reads like a template");
    assert.match(result.message, /Add at least one metric or named outcome/);
  });
});

describe("CoverLetterService call-to-action courtesy detection", () => {
  it("reports a strong close with contact details but no courtesy sign-off", async () => {
    mockLetter(
      "I built the billing system. I look forward to a chance to discuss the role and can be reached at ada@example.com.",
    );

    const service = new CoverLetterService();
    const result = await service.checkCallToAction("user-1", "cl-1");

    assert.equal(result.grade, "strong");
    assert.equal(result.hasContactDetails, true);
    assert.equal(result.courteousClosing, false);
  });
});

describe("CoverLetterService readiness size bands", () => {
  const words = (count: number) =>
    Array.from({ length: count }, (_, i) => `word${i}`).join(" ");

  it("keeps the full size bonus at the 450-word upper bound", async () => {
    mockLetter(words(450), { jobId: "job-1" });

    const service = new CoverLetterService();
    const result = await service.auditReadinessScore("user-1", "cl-1");

    assert.equal(result.readinessScore, 100);
    assert.equal(result.verdict, "Ready to Send");
  });

  it("does not award size credit to an oversized letter above 450 words", async () => {
    mockLetter(words(500), { jobId: "job-1" });

    const service = new CoverLetterService();
    const result = await service.auditReadinessScore("user-1", "cl-1");

    // 50 base + 15 job link + 10 completed; no size bonus for 500 words.
    assert.equal(result.readinessScore, 75);
    assert.equal(result.verdict, "Needs Review");
  });
});
