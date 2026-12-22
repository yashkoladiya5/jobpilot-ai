import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { interviewQuestionsSchema } from "../src/services/ai/schemas/interview.schema";
import {
  coverLetterSchema,
  coverLetterToneSchema,
} from "../src/services/ai/schemas/cover-letter.schema";
import { generateCoverLetterSchema } from "../src/validators/cover-letter.validator";
import { SUPPORTED_COVER_LETTER_TONES } from "../src/constants";

const question = () => ({
  question: "Tell me about a time you led a project.",
  category: "behavioral",
  difficulty: "medium",
  expectedPoints: [
    "Led a team",
    "led a team",
    "  Delivered results  ",
    "Delivered results",
  ],
});

const fullInterviewPayload = () => ({
  hrQuestions: Array(5).fill(null).map(question),
  technicalQuestions: Array(5).fill(null).map(question),
  behavioralQuestions: Array(5).fill(null).map(question),
  situationalQuestions: Array(5).fill(null).map(question),
  followUpQuestions: Array(3).fill(null).map(question),
});

describe("AI Schema Normalization Unit Tests", () => {
  it("expectedPoints are trimmed and deduplicated case-insensitively", () => {
    const parsed = interviewQuestionsSchema.safeParse(fullInterviewPayload());
    assert.equal(parsed.success, true);
    if (!parsed.success) return;
    assert.deepEqual(parsed.data.hrQuestions[0].expectedPoints, [
      "Led a team",
      "Delivered results",
    ]);
  });

  it("expectedPoints normalizes category and difficulty casing", () => {
    const parsed = interviewQuestionsSchema.safeParse(fullInterviewPayload());
    assert.equal(parsed.success, true);
    if (!parsed.success) return;
    // The schema normalizes whatever category the model sent; it does not
    // force each array to a fixed category.
    assert.equal(parsed.data.hrQuestions[0].category, "BEHAVIORAL");
    assert.equal(parsed.data.hrQuestions[0].difficulty, "MEDIUM");
  });

  it("expectedPoints rejects more than eight points", () => {
    const payload = fullInterviewPayload();
    payload.hrQuestions = Array(5).fill(null).map(() => ({
      ...question(),
      expectedPoints: ["Point one", "Point two", "Point three", "Point four", "Point five", "Point six", "Point seven", "Point eight", "Point nine"],
    }));
    const parsed = interviewQuestionsSchema.safeParse(payload);
    assert.equal(parsed.success, false);
  });

  it("every canonical tone passes the AI schema and the route validator", () => {
    for (const tone of SUPPORTED_COVER_LETTER_TONES) {
      assert.equal(coverLetterToneSchema.safeParse(tone).success, true);
      const body = generateCoverLetterSchema.safeParse({
        body: {
          resumeId: "abc123",
          jobDescription: "We are hiring a software engineer.",
          tone,
        },
      });
      assert.equal(body.success, true, `tone ${tone} was rejected`);
    }
  });

  it("unknown tones are rejected by both layers", () => {
    assert.equal(coverLetterToneSchema.safeParse("pirate").success, false);
    const body = generateCoverLetterSchema.safeParse({
      body: {
        resumeId: "abc123",
        jobDescription: "We are hiring.",
        tone: "pirate",
      },
    });
    assert.equal(body.success, false);
  });

  it("cover letter schema trims, dedupes highlights, and normalizes tone", () => {
    const parsed = coverLetterSchema.safeParse({
      coverLetter: "a".repeat(120),
      keyHighlights: ["React", "react", "TypeScript"],
      tone: "PROfessional",
      wordCount: 120,
    });
    assert.equal(parsed.success, true);
    if (!parsed.success) return;
    assert.deepEqual(parsed.data.keyHighlights, ["React", "TypeScript"]);
    assert.equal(parsed.data.tone, "professional");
  });

  it("cover letter schema rejects letters below the 100-character floor", () => {
    const parsed = coverLetterSchema.safeParse({
      coverLetter: "a".repeat(99),
      keyHighlights: ["React"],
      tone: "professional",
      wordCount: 20,
    });
    assert.equal(parsed.success, false);
  });
});