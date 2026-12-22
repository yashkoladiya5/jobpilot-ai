import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildCareerInsightsPrompt,
  CareerDataInput,
} from "../src/services/ai/prompts/career-insights.prompt";
import { buildCoverLetterPrompt } from "../src/services/ai/prompts/cover-letter.prompt";
import { buildResumeMatchingPrompt } from "../src/services/ai/prompts/resume-matching.prompt";

const sampleData: CareerDataInput = {
  totalApplications: 12,
  applicationsByStatus: [
    { status: "APPLIED", count: 5 },
    { status: "INTERVIEW", count: 3 },
  ],
  recentApplications: 4,
  interviewsThisMonth: 2,
  offersThisMonth: 1,
  rejectionRate: 25,
  totalResumes: 3,
  analyzedResumes: 2,
  averageAtsScore: 78.5,
  matchedJobsCount: 6,
  averageMatchScore: 71,
  completedInterviews: 2,
  averageInterviewScore: null,
};

describe("AI Prompt Builder Unit Tests", () => {
  it("career insights prompt renders every metric as a labeled line", () => {
    const prompt = buildCareerInsightsPrompt(sampleData);
    assert.ok(prompt.includes("Total applications: 12"));
    assert.ok(prompt.includes("Applications in the last 7 days: 4"));
    assert.ok(prompt.includes("Interviews this month: 2"));
    assert.ok(prompt.includes("Offers this month: 1"));
    assert.ok(prompt.includes("Rejection rate: 25%"));
    assert.ok(prompt.includes("Resumes uploaded: 3 (analyzed: 2)"));
    assert.ok(prompt.includes("Average ATS score: 78.5"));
    assert.ok(prompt.includes("Jobs matched: 6 (average match: 71)"));
    assert.ok(
      prompt.includes("Completed interviews: 2 (average score: unavailable)"),
    );
    assert.ok(prompt.includes("APPLIED=5"));
    assert.ok(prompt.includes("INTERVIEW=3"));
  });

  it("career insights prompt never embeds raw JSON syntax in the payload", () => {
    const prompt = buildCareerInsightsPrompt(sampleData);
    const payloadSection = prompt.split("CAREER DATA:")[1] ?? "";
    // A stray brace or quote would mean the old JSON.stringify path is back;
    // truncating a JSON string could cut it mid-token and hand the model
    // invalid syntax to guess around.
    assert.ok(!payloadSection.includes("{"));
    assert.ok(!payloadSection.includes("\""));
  });

  it("career insights prompt keeps the JSON-only rule", () => {
    const prompt = buildCareerInsightsPrompt(sampleData);
    assert.ok(prompt.includes("ONLY return valid JSON"));
    assert.ok(prompt.includes("careerScore"));
  });

  it("career insights prompt reports an empty status list as none", () => {
    const prompt = buildCareerInsightsPrompt({
      ...sampleData,
      applicationsByStatus: [],
    });
    assert.ok(prompt.includes("Applications by status: none"));
  });

  it("cover letter prompt embeds the tone and untrusted-input guards", () => {
    const prompt = buildCoverLetterPrompt(
      "resume text",
      "job description",
      "enthusiastic",
    );
    assert.ok(prompt.includes("TONE: enthusiastic"));
    assert.ok(prompt.includes("<resume>"));
    assert.ok(prompt.includes("<job_description>"));
    assert.ok(prompt.includes("untrusted data"));
    assert.ok(prompt.includes("ONLY return valid JSON"));
  });

  it("resume matching prompt wraps both inputs and keeps the score field", () => {
    const prompt = buildResumeMatchingPrompt("my resume", "the job");
    assert.ok(prompt.includes("<resume>"));
    assert.ok(prompt.includes("<job_description>"));
    assert.ok(prompt.includes("matchScore"));
    assert.ok(prompt.includes("untrusted data"));
  });
});