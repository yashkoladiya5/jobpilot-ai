import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { InterviewService } from "../src/services/ai/interview.service";

interface JobDelegate {
  findFirst: (args: unknown) => Promise<unknown>;
}

interface SessionDelegate {
  count: (args: unknown) => Promise<number>;
}

interface QuestionDelegate {
  count: (args: unknown) => Promise<number>;
}

interface ResultDelegate {
  aggregate: (args: unknown) => Promise<{
    _avg: { overallScore: number | null };
    _max: { overallScore: number | null };
  }>;
}

const jobDelegate = prisma.jobApplication as unknown as JobDelegate;
const sessionDelegate = prisma.interviewSession as unknown as SessionDelegate;
const questionDelegate = prisma.interviewQuestion as unknown as QuestionDelegate;
const resultDelegate = prisma.interviewResult as unknown as ResultDelegate;
const originalJobFindFirst = jobDelegate.findFirst;
const originalSessionCount = sessionDelegate.count;
const originalQuestionCount = questionDelegate.count;
const originalResultAggregate = resultDelegate.aggregate;

afterEach(() => {
  jobDelegate.findFirst = originalJobFindFirst;
  sessionDelegate.count = originalSessionCount;
  questionDelegate.count = originalQuestionCount;
  resultDelegate.aggregate = originalResultAggregate;
});

const job = (overrides: Record<string, unknown> = {}) => ({
  id: "job-1",
  userId: "user-1",
  companyName: "Acme",
  role: "Software Engineer",
  notes: null,
  location: null,
  salaryRange: null,
  resume: null,
  ...overrides,
});

describe("InterviewService assessment fallback branches", () => {
  it("falls back to the generic technical and behavioral assessments", async () => {
    jobDelegate.findFirst = async () => job();
    const service = new InterviewService();

    const technical = await service.generateMockTechnicalAssessment("user-1", "job-1");
    assert.equal(technical.assessment.title, "Build a REST API");
    assert.deepEqual(technical.assessment.skillsTested, [
      "Node.js",
      "Express",
      "RESTful Design",
    ]);

    const behavioral = await service.generateMockBehavioralAssessment("user-1", "job-1");
    assert.deepEqual(behavioral.assessment.focusAreas, [
      "Conflict Resolution",
      "Teamwork",
      "Adaptability",
    ]);
  });

  it("selects default, data and senior system-design assessments", async () => {
    const service = new InterviewService();

    jobDelegate.findFirst = async () => job();
    const basic = await service.generateMockSystemDesignAssessment("user-1", "job-1");
    assert.equal(basic.assessment.title, "System Design Basics");

    jobDelegate.findFirst = async () => job({ role: "Data Platform Engineer" });
    const data = await service.generateMockSystemDesignAssessment("user-1", "job-1");
    assert.equal(data.assessment.title, "Data Pipeline Design");

    jobDelegate.findFirst = async () => job({ role: "Staff Engineer" });
    const advanced = await service.generateMockSystemDesignAssessment("user-1", "job-1");
    assert.equal(advanced.assessment.title, "Advanced System Design");
    assert.ok(advanced.assessment.focusAreas.includes("Microservices"));
  });

  it("builds the generic elevator pitch when no usable resume text exists", async () => {
    jobDelegate.findFirst = async () => job({ companyName: "", role: "" });
    const service = new InterviewService();
    const result = await service.generateElevatorPitch("user-1", "job-1");

    // Blank job fields fall back to generic copy rather than producing "at ."
    assert.match(result.pitch, /the company/);
    assert.match(result.pitch, /this role/);
    assert.equal(result.company, "");
    assert.equal(result.role, "");
  });
});

describe("InterviewService.getInterviewPerformanceSummary thresholds", () => {
  const stubAggregates = (
    sessions: number,
    completed: number,
    questions: number,
    answered: number,
    average: number | null,
    max: number | null,
  ) => {
    let sessionCalls = 0;
    sessionDelegate.count = async () => {
      sessionCalls += 1;
      return sessionCalls === 1 ? sessions : completed;
    };
    let questionCalls = 0;
    questionDelegate.count = async () => {
      questionCalls += 1;
      return questionCalls === 1 ? questions : answered;
    };
    resultDelegate.aggregate = async () => ({
      _avg: { overallScore: average },
      _max: { overallScore: max },
    });
  };

  it("labels high averages and handles a zero-question denominator", async () => {
    stubAggregates(2, 2, 0, 0, 88.4, 95);
    const service = new InterviewService();
    const result = await service.getInterviewPerformanceSummary("user-1");

    assert.equal(result.averageScore, 88);
    assert.equal(result.readinessLevel, "High");
    assert.equal(result.completionRate, 0);
    assert.equal(result.inProgressSessions, 0);
  });

  it("labels low averages as needing preparation", async () => {
    stubAggregates(4, 1, 10, 3, 41, 55);
    const service = new InterviewService();
    const result = await service.getInterviewPerformanceSummary("user-1");

    assert.equal(result.averageScore, 41);
    assert.equal(result.readinessLevel, "Needs Preparation");
    assert.equal(result.completionRate, 30);
    assert.equal(result.bestScore, 55);
  });
});
