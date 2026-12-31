import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { InterviewService } from "../src/services/ai/interview.service";

interface JobDelegate {
  findFirst: (args: unknown) => Promise<unknown>;
}

interface SessionDelegate {
  findFirst: (args: unknown) => Promise<unknown>;
}

interface QuestionDelegate {
  findMany: (args: unknown) => Promise<unknown[]>;
}

const jobDelegate = prisma.jobApplication as unknown as JobDelegate;
const sessionDelegate = prisma.interviewSession as unknown as SessionDelegate;
const questionDelegate = prisma.interviewQuestion as unknown as QuestionDelegate;
const originalJobFindFirst = jobDelegate.findFirst;
const originalSessionFindFirst = sessionDelegate.findFirst;
const originalQuestionFindMany = questionDelegate.findMany;

afterEach(() => {
  jobDelegate.findFirst = originalJobFindFirst;
  sessionDelegate.findFirst = originalSessionFindFirst;
  questionDelegate.findMany = originalQuestionFindMany;
});

const job = (overrides: Record<string, unknown> = {}) => ({
  id: "job-1",
  userId: "user-1",
  role: "Backend Developer",
  companyName: "Acme",
  ...overrides,
});

describe("InterviewService assessment default branches", () => {
  it("uses the REST API task for unrecognized technical roles", async () => {
    jobDelegate.findFirst = async () => job({ role: "Backend Developer" });
    const result = await new InterviewService().generateMockTechnicalAssessment(
      "user-1",
      "job-1",
    );
    assert.equal(result.assessment.title, "Build a REST API");
    assert.deepEqual(result.assessment.skillsTested, [
      "Node.js",
      "Express",
      "RESTful Design",
    ]);
  });

  it("uses the default behavioral assessment for non-leadership roles", async () => {
    jobDelegate.findFirst = async () => job({ role: "Accountant" });
    const result = await new InterviewService().generateMockBehavioralAssessment(
      "user-1",
      "job-1",
    );
    assert.equal(result.assessment.title, "Behavioral & Cultural Fit Interview");
    assert.ok(!result.assessment.focusAreas.includes("Leadership"));
    assert.ok(result.assessment.focusAreas.includes("Conflict Resolution"));
  });

  it("selects data, senior and default system design assessments", async () => {
    const service = new InterviewService();

    jobDelegate.findFirst = async () => job({ role: "Data Engineer" });
    const data = await service.generateMockSystemDesignAssessment("user-1", "job-1");
    assert.equal(data.assessment.title, "Data Pipeline Design");

    jobDelegate.findFirst = async () => job({ role: "Architect" });
    const senior = await service.generateMockSystemDesignAssessment("user-1", "job-1");
    assert.equal(senior.assessment.title, "Advanced System Design");

    jobDelegate.findFirst = async () => job({ role: "Backend Developer" });
    const plain = await service.generateMockSystemDesignAssessment("user-1", "job-1");
    assert.equal(plain.assessment.title, "System Design Basics");
    assert.ok(plain.assessment.focusAreas.includes("Caching Strategy"));
  });
});

describe("InterviewService prep budget and answer-length boundaries", () => {
  it("uses the default sixty-minute budget and clips long heaviest questions in the message", async () => {
    const longQuestion = `Describe a time you ${"resolved a conflict ".repeat(6)}`;
    sessionDelegate.findFirst = async () => ({
      id: "sess-1",
      userId: "user-1",
      questions: [
        { orderIndex: 1, question: longQuestion },
        { orderIndex: 2, question: "What is REST?" },
      ],
    });

    const result = await new InterviewService().getPrepTimeBudget("user-1", "sess-1");

    assert.equal(result.totalMinutes, 60);
    assert.equal(
      result.plan.reduce((sum, slot) => sum + slot.prepMinutes, 0),
      60,
    );
    assert.equal(result.heaviestPrep, longQuestion);
    assert.ok(result.message.includes(`"${longQuestion.slice(0, 60)}"`));
    assert.ok(!result.message.includes(longQuestion));
  });

  it("handles blank question text without dividing weights into NaN", async () => {
    sessionDelegate.findFirst = async () => ({
      id: "sess-1",
      userId: "user-1",
      questions: [
        { orderIndex: 1, question: "   " },
        { orderIndex: 2, question: "   " },
      ],
    });

    const result = await new InterviewService().getPrepTimeBudget(
      "user-1",
      "sess-1",
      6,
    );

    assert.equal(result.plan.length, 2);
    assert.deepEqual(
      result.plan.map((slot) => slot.prepMinutes),
      [3, 3],
    );
    assert.ok(result.plan.every((slot) => Number.isInteger(slot.prepMinutes)));
  });

  it("treats exactly 40 and 250 words as good and 39 or 251 as out of range", async () => {
    sessionDelegate.findFirst = async () => ({ id: "sess-1", userId: "user-1" });
    const words = (count: number) =>
      Array.from({ length: count }, (_, i) => `w${i}`).join(" ");
    questionDelegate.findMany = async () => [
      { id: "q-39", question: "Q39", answer: words(39), orderIndex: 1 },
      { id: "q-40", question: "Q40", answer: words(40), orderIndex: 2 },
      { id: "q-250", question: "Q250", answer: words(250), orderIndex: 3 },
      { id: "q-251", question: "Q251", answer: words(251), orderIndex: 4 },
    ];

    const result = await new InterviewService().adviseAnswerLength(
      "user-1",
      "sess-1",
    );

    assert.deepEqual(
      result.perAnswer.map((entry) => [entry.questionId, entry.verdict]),
      [
        ["q-39", "too-short"],
        ["q-40", "good"],
        ["q-250", "good"],
        ["q-251", "too-long"],
      ],
    );
    assert.equal(result.answersNeedingWork, 2);
    assert.match(result.message, /2 of 4 answers/);
  });
});
