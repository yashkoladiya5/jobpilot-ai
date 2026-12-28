import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { CoverLetterService } from "../src/services/ai/cover-letter.service";

interface CoverLetterDelegate {
  findFirst: (args: unknown) => Promise<unknown>;
}

const delegate = prisma.coverLetter as unknown as CoverLetterDelegate;
const originalFindFirst = delegate.findFirst;

afterEach(() => {
  delegate.findFirst = originalFindFirst;
});

const completedLetter = (text: string, overrides: Record<string, unknown> = {}) => ({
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
  delegate.findFirst = async () => completedLetter(text, overrides);
};

describe("CoverLetterService.scoreLetterSpecificity", () => {
  it("rewards metrics, a named role and job keywords", async () => {
    mockLetter(
      "I am excited for the position of engineer. I grew our users by 35% and shipped 5x more features.",
      { jobDescription: "senior platform engineer required" },
    );

    const service = new CoverLetterService();
    const result = await service.scoreLetterSpecificity("user-1", "cl-1");

    assert.equal(result.quantifiedAchievements, 2);
    assert.equal(result.namesSpecificRole, true);
    assert.deepEqual(result.genericPhrasesFound, []);
    // 40 base + 2*15 metrics + 10 role + 4 job words = 84 -> personalized.
    assert.equal(result.score, 84);
    assert.equal(result.grade, "personalized");
    assert.match(result.message, /Strong, specific letter/);
  });

  it("penalizes filler phrases and can grade a letter as templated", async () => {
    mockLetter(
      "I am a team player and hard-working professional with a proven track record of detail-oriented results-driven work.",
    );

    const service = new CoverLetterService();
    const result = await service.scoreLetterSpecificity("user-1", "cl-1");

    assert.ok(result.genericPhrasesFound.length >= 4);
    // 40 base, no metrics, heavy filler penalty lands below the mixed grade.
    assert.ok(result.score < 50, `score was ${result.score}`);
    assert.equal(result.grade, "reads like a template");
    assert.match(result.message, /Replace \d+ generic phrase/);
  });
});

describe("CoverLetterService.checkCallToAction", () => {
  it("grades a closing with explicit next steps and contact details as strong", async () => {
    mockLetter(
      "I led the platform migration for my team. " +
        "I look forward to discussing this role with you. " +
        "Please contact me at ada@example.com. Sincerely, Ada",
    );

    const service = new CoverLetterService();
    const result = await service.checkCallToAction("user-1", "cl-1");

    assert.equal(result.grade, "strong");
    assert.ok(result.ctaSignalsFound.length >= 2);
    assert.equal(result.hasContactDetails, true);
    assert.equal(result.courteousClosing, true);
    assert.match(result.advice, /invites the next step/i);
  });

  it("marks a letter without any ask as missing", async () => {
    mockLetter(
      "I enjoy building systems. I believe infrastructure matters. Thanks for reading.",
    );

    const service = new CoverLetterService();
    const result = await service.checkCallToAction("user-1", "cl-1");

    assert.equal(result.grade, "missing");
    assert.deepEqual(result.ctaSignalsFound, []);
    assert.match(result.advice, /never asks for anything/i);
  });
});

describe("CoverLetterService.checkLengthConstraints", () => {
  it("flags a letter below the word floor with an actionable issue", async () => {
    mockLetter("Too brief. Two short sentences only.");

    const service = new CoverLetterService();
    const result = await service.checkLengthConstraints("user-1", "cl-1");

    assert.equal(result.verdict, "too_short");
    assert.deepEqual(result.targetRange, { min: 250, max: 400 });
    assert.ok(
      result.issues.some((issue) => issue.includes("more words to reach the 250-word floor")),
    );
    assert.ok(result.issues.some((issue) => issue.includes("at least 3 paragraphs")));
  });

  it("accepts a well-sized letter without issues", async () => {
    // Exactly 30-word sentences: the paragraph check counts words, but the
    // long-sentence check only flags sentences strictly over 30 words.
    const sentence = (filler: number) =>
      Array.from({ length: 30 }, (_, i) => `w${filler}_${i}`).join(" ") + ".";
    const paragraph = (filler: number) =>
      [sentence(filler * 100 + 1), sentence(filler * 100 + 2), sentence(filler * 100 + 3)].join(" ");
    mockLetter(`${paragraph(1)}\n\n${paragraph(2)}\n\n${paragraph(3)}`);

    const service = new CoverLetterService();
    const result = await service.checkLengthConstraints("user-1", "cl-1");

    assert.equal(result.verdict, "within_range");
    assert.equal(result.paragraphCount, 3);
    assert.deepEqual(result.issues, []);
    assert.match(result.message, /Well sized/);
  });

  it("reports over-long sentences separately", async () => {
    const longSentence = Array.from({ length: 35 }, (_, i) => `w${i}`).join(" ");
    mockLetter(
      `Intro sentence here. ${longSentence} end. Another short one. Yet another sentence.`,
    );

    const service = new CoverLetterService();
    const result = await service.checkLengthConstraints("user-1", "cl-1");

    assert.equal(result.longSentences.length, 1);
    assert.ok(result.issues.some((issue) => issue.includes("exceed 30 words")));
  });
});

describe("CoverLetterService.scoreOpeningHook", () => {
  it("penalizes a cliché opener", async () => {
    mockLetter(
      "I am writing to express my interest in the role. I have experience with distributed systems.",
    );

    const service = new CoverLetterService();
    const result = await service.scoreOpeningHook("user-1", "cl-1");

    assert.deepEqual(result.clichesFound, ["i am writing to express"]);
    // 50 base - 15 cliche + 5 generic-words bonus = 40 -> weak.
    assert.equal(result.score, 40);
    assert.equal(result.grade, "weak");
    assert.match(result.advice, /Drop "i am writing to express"/);
  });

  it("rewards a proof-led opener with a metric and an action verb", async () => {
    mockLetter(
      "I shipped a 35% faster checkout for my team last quarter. It reduced support tickets by half.",
    );

    const service = new CoverLetterService();
    const result = await service.scoreOpeningHook("user-1", "cl-1");

    assert.deepEqual(result.clichesFound, []);
    // 50 + 20 metric + 15 action-verb + 5 company-free words = 90 -> strong.
    assert.equal(result.score, 90);
    assert.equal(result.grade, "strong");
    assert.match(result.advice, /leads with proof/i);
  });
});

describe("CoverLetterService.auditReadinessScore", () => {
  it("marks a linked, completed, well-sized letter as ready", async () => {
    const longText = Array.from({ length: 250 }, (_, i) => `word${i}`).join(" ");
    mockLetter(longText, { jobId: "job-1" });

    const service = new CoverLetterService();
    const result = await service.auditReadinessScore("user-1", "cl-1");

    // 50 base + 25 size + 15 job link + 10 completed = 100.
    assert.equal(result.readinessScore, 100);
    assert.equal(result.verdict, "Ready to Send");
    assert.equal(result.isLinkedToJob, true);
  });

  it("flags a short, unlinked, incomplete letter for review", async () => {
    mockLetter("A brief note about my interest.", { status: "PROCESSING" });

    const service = new CoverLetterService();
    const result = await service.auditReadinessScore("user-1", "cl-1");

    // No size bonus, no job link, no completion bonus: base 50 only.
    assert.equal(result.readinessScore, 50);
    assert.equal(result.verdict, "Needs Review");
    assert.equal(result.isLinkedToJob, false);
  });
});