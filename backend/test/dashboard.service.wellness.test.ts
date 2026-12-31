import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { DashboardService } from "../src/services/dashboard.service";
import { MS_PER_DAY } from "../src/utils/dates";

interface JobDelegate {
  count: (args: unknown) => Promise<number>;
  findMany: (args: unknown) => Promise<unknown[]>;
}

interface ResumeDelegate {
  findFirst: (args: unknown) => Promise<unknown>;
}

const jobDelegate = prisma.jobApplication as unknown as JobDelegate;
const resumeDelegate = prisma.resume as unknown as ResumeDelegate;
const originalJobCount = jobDelegate.count;
const originalJobFindMany = jobDelegate.findMany;
const originalResumeFindFirst = resumeDelegate.findFirst;

afterEach(() => {
  jobDelegate.count = originalJobCount;
  jobDelegate.findMany = originalJobFindMany;
  resumeDelegate.findFirst = originalResumeFindFirst;
});

const daysAgoDate = (days: number) => new Date(Date.now() - days * MS_PER_DAY);

describe("DashboardService.suggestResumeUpdate", () => {
  it("prompts a new user to create their first resume", async () => {
    let args: Record<string, unknown> | undefined;
    resumeDelegate.findFirst = async (a) => {
      args = a as Record<string, unknown>;
      return null;
    };

    const result = await new DashboardService().suggestResumeUpdate("user-1");

    assert.deepEqual(args?.where, { userId: "user-1" });
    assert.deepEqual(args?.orderBy, { updatedAt: "desc" });
    assert.equal(result.needsUpdate, false);
    assert.equal(result.actionRequired, "Create Resume");
    assert.match(result.message, /haven't created a resume/);
  });

  it("requests an update only after sixty days without a resume refresh", async () => {
    resumeDelegate.findFirst = async () => ({
      id: "res-1",
      fileName: "resume.pdf",
      updatedAt: daysAgoDate(61),
    });
    const stale = await new DashboardService().suggestResumeUpdate("user-1");
    assert.equal(stale.needsUpdate, true);
    assert.equal(stale.actionRequired, "Update Resume");
    assert.equal(stale.daysSinceUpdate, 61);

    resumeDelegate.findFirst = async () => ({
      id: "res-1",
      fileName: "resume.pdf",
      updatedAt: daysAgoDate(30),
    });
    const fresh = await new DashboardService().suggestResumeUpdate("user-1");
    assert.equal(fresh.needsUpdate, false);
    assert.equal(fresh.actionRequired, "None");
    assert.match(fresh.message, /up to date/);
  });
});

describe("DashboardService.suggestUrgentAction", () => {
  it("surfaces a high-urgency interview window and returns its role and company", async () => {
    let args: Record<string, unknown> | undefined;
    jobDelegate.findMany = async (a) => {
      args = a as Record<string, unknown>;
      return [{ role: "Engineer", companyName: "Acme" }];
    };

    const result = await new DashboardService().suggestUrgentAction("user-1");

    const where = args?.where as {
      status: string;
      updatedAt: { gte: Date; lte: Date };
    };
    assert.equal(where.status, "INTERVIEW");
    assert.equal(where.updatedAt.lte.getTime() - where.updatedAt.gte.getTime(), 2 * MS_PER_DAY);
    assert.equal(result.urgency, "High");
    assert.equal(result.actionRequired, "Prepare for Interview");
    assert.match(result.message, /Engineer at Acme/);
  });

  it("recommends browsing listings when nothing is urgent", async () => {
    jobDelegate.findMany = async () => [];

    const result = await new DashboardService().suggestUrgentAction("user-1");

    assert.equal(result.urgency, "Low");
    assert.equal(result.actionRequired, "Apply for Jobs");
  });
});

describe("DashboardService.suggestMotivation", () => {
  const runWith = async (recentApps: number) => {
    jobDelegate.count = async () => recentApps;
    return new DashboardService().suggestMotivation("user-1");
  };

  it("starts a quiet week with an action prompt", async () => {
    const result = await runWith(0);
    assert.equal(result.recentApplications, 0);
    assert.match(result.quote, /getting started/);
    assert.match(result.context, /haven't applied/);
  });

  it("keeps steady progress in the middle band including the ten-application boundary", async () => {
    for (const count of [1, 10]) {
      const result = await runWith(count);
      assert.equal(result.recentApplications, count);
      assert.match(result.quote, /Perseverance/);
      assert.match(result.context, /steady progress/);
    }
  });

  it("celebrates a high-volume week", async () => {
    const result = await runWith(11);
    assert.match(result.quote, /Success is no accident/);
    assert.match(result.context, /on fire/);
  });
});

describe("DashboardService.suggestRest", () => {
  const runWith = async (recentApplications: number) => {
    jobDelegate.count = async () => recentApplications;
    return new DashboardService().suggestRest("user-1");
  };

  it("flags burnout only above fifty applications in a week", async () => {
    const boundary = await runWith(50);
    assert.equal(boundary.isBurnoutRisk, false);
    assert.match(boundary.message, /sustainable/);

    const overloaded = await runWith(51);
    assert.equal(overloaded.isBurnoutRisk, true);
    assert.match(overloaded.message, /burnout/);
  });
});
