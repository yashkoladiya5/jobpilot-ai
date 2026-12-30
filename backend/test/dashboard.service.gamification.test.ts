import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { DashboardService } from "../src/services/dashboard.service";

interface JobDelegate {
  count: (args: unknown) => Promise<number>;
}

interface ResumeDelegate {
  count: (args: unknown) => Promise<number>;
}

const jobDelegate = prisma.jobApplication as unknown as JobDelegate;
const resumeDelegate = prisma.resume as unknown as ResumeDelegate;
const originalJobCount = jobDelegate.count;
const originalResumeCount = resumeDelegate.count;

afterEach(() => {
  jobDelegate.count = originalJobCount;
  resumeDelegate.count = originalResumeCount;
});

const mockState = (state: {
  applications: number;
  resumes: number;
  interviews: number;
}) => {
  resumeDelegate.count = async () => state.resumes;
  jobDelegate.count = async (a) => {
    const status = (a as { where: { status?: string } }).where.status;
    return status === "INTERVIEW" ? state.interviews : state.applications;
  };
};

describe("DashboardService.getGamificationScore", () => {
  it("reaches the expert level with resumes, applications and interviews", async () => {
    mockState({ applications: 30, resumes: 2, interviews: 5 });

    const service = new DashboardService();
    const result = await service.getGamificationScore("user-1");

    // 20 + 10 resume points, 50 application points (capped), 20 interview points.
    assert.equal(result.score, 100);
    assert.equal(result.maxScore, 100);
    assert.equal(result.level, "Expert");
    assert.equal(result.nextMilestone, "Keep up the great momentum!");
  });

  it("starts a new account at zero with a resume prompt", async () => {
    mockState({ applications: 0, resumes: 0, interviews: 0 });

    const service = new DashboardService();
    const result = await service.getGamificationScore("user-1");

    assert.equal(result.score, 0);
    assert.equal(result.level, "Beginner");
    assert.equal(result.nextMilestone, "Add a resume to earn points!");
  });

  it("prompts for more applications below the ten-application mark", async () => {
    mockState({ applications: 5, resumes: 1, interviews: 0 });

    const service = new DashboardService();
    const result = await service.getGamificationScore("user-1");

    // 20 resume + 10 applications = 30, still Beginner.
    assert.equal(result.score, 30);
    assert.equal(result.level, "Beginner");
    assert.equal(result.nextMilestone, "Apply to 10 jobs to reach the next level.");
  });

  it("caps the score at one hundred for extreme activity", async () => {
    mockState({ applications: 500, resumes: 10, interviews: 50 });

    const service = new DashboardService();
    const result = await service.getGamificationScore("user-1");

    assert.equal(result.score, 100);
    assert.equal(result.maxScore, 100);
    assert.equal(result.level, "Expert");
  });

  it("reaches intermediate and asks for an interview", async () => {
    mockState({ applications: 15, resumes: 1, interviews: 0 });

    const service = new DashboardService();
    const result = await service.getGamificationScore("user-1");

    // 20 resume + 30 applications = 50, the intermediate threshold.
    assert.equal(result.score, 50);
    assert.equal(result.level, "Intermediate");
    assert.equal(result.nextMilestone, "Secure an interview to boost your score.");
  });
});