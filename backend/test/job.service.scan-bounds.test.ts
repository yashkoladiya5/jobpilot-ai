import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { JobService } from "../src/services/job.service";

interface JobDelegate {
  findMany: (args: unknown) => Promise<unknown[]>;
}

interface UserDelegate {
  findUnique: (args: unknown) => Promise<unknown>;
}

const jobDelegate = prisma.jobApplication as unknown as JobDelegate;
const userDelegate = prisma.user as unknown as UserDelegate;
const originalFindMany = jobDelegate.findMany;
const originalUserFindUnique = userDelegate.findUnique;

afterEach(() => {
  jobDelegate.findMany = originalFindMany;
  userDelegate.findUnique = originalUserFindUnique;
});

const existingUser = () => ({ id: "user-1", email: "user@example.com" });

describe("JobService.detectDuplicateApplications", () => {
  it("keeps the newest 1000 applications and groups them oldest-first", async () => {
    userDelegate.findUnique = async () => existingUser();
    let args: Record<string, unknown> | undefined;
    jobDelegate.findMany = async (a) => {
      args = a as Record<string, unknown>;
      // The database returns newest-first (desc order); the service must
      // reverse into oldest-first before grouping.
      return [
        {
          id: "new",
          companyName: "Acme",
          role: "Engineer",
          status: "APPLIED",
          appliedDate: new Date("2026-06-01T00:00:00Z"),
        },
        {
          id: "old",
          companyName: "Acme",
          role: "Engineer",
          status: "SAVED",
          appliedDate: new Date("2026-01-01T00:00:00Z"),
        },
      ];
    };

    const service = new JobService();
    const result = await service.detectDuplicateApplications("user-1");

    assert.equal(args?.take, 1000);
    assert.deepEqual(args?.orderBy, { appliedDate: "desc" });
    assert.equal(result.applicationsScanned, 2);
    assert.equal(result.duplicateGroups, 1);

    const group = result.duplicates[0];
    assert.equal(group.companyName, "Acme");
    // Oldest entry first after the in-memory reverse.
    assert.deepEqual(group.applicationIds, ["old", "new"]);
    assert.deepEqual(group.statuses, ["SAVED", "APPLIED"]);
    assert.equal(group.earliestApplied, "2026-01-01T00:00:00.000Z");
    assert.equal(group.latestApplied, "2026-06-01T00:00:00.000Z");
  });

  it("reports no duplicates when every company/role pair appears once", async () => {
    userDelegate.findUnique = async () => existingUser();
    jobDelegate.findMany = async () => [
      {
        id: "a",
        companyName: "Acme",
        role: "Engineer",
        status: "APPLIED",
        appliedDate: new Date("2026-01-01T00:00:00Z"),
      },
      {
        id: "b",
        companyName: "Beta",
        role: "Designer",
        status: "APPLIED",
        appliedDate: new Date("2026-02-01T00:00:00Z"),
      },
    ];

    const service = new JobService();
    const result = await service.detectDuplicateApplications("user-1");

    assert.equal(result.duplicateGroups, 0);
    assert.deepEqual(result.duplicates, []);
    assert.match(result.message, /No repeated company/);
  });

  it("keeps punctuation-only company names distinct", async () => {
    userDelegate.findUnique = async () => existingUser();
    jobDelegate.findMany = async () => [
      {
        id: "a",
        companyName: "+",
        role: "Engineer",
        status: "APPLIED",
        appliedDate: new Date("2026-01-01T00:00:00Z"),
      },
      {
        id: "b",
        companyName: "*",
        role: "Engineer",
        status: "SAVED",
        appliedDate: new Date("2026-01-02T00:00:00Z"),
      },
    ];

    const service = new JobService();
    const result = await service.detectDuplicateApplications("user-1");

    assert.equal(result.duplicateGroups, 0);
  });
});

describe("JobService.getJobs", () => {
  it("caps the job list scan at 500 rows and defaults to newest first", async () => {
    let args: Record<string, unknown> | undefined;
    jobDelegate.findMany = async (a) => {
      args = a as Record<string, unknown>;
      return [];
    };

    const service = new JobService();
    const result = await service.getJobs("user-1");

    assert.equal(args?.take, 500);
    assert.deepEqual(args?.orderBy, { appliedDate: "desc" });
    assert.deepEqual(args?.where, { userId: "user-1" });
    assert.deepEqual(result, []);
  });
});

describe("JobService.getRecentSalaryInsights", () => {
  it("scans only the newest 1000 rows", async () => {
    let args: Record<string, unknown> | undefined;
    jobDelegate.findMany = async (a) => {
      args = a as Record<string, unknown>;
      return [
        {
          salaryRange: "$100k-$120k",
          role: "Engineer",
          companyName: "Acme",
          status: "OFFER",
        },
      ];
    };

    const service = new JobService();
    const result = await service.getRecentSalaryInsights("user-1");

    assert.equal(args?.take, 1000);
    assert.deepEqual(args?.orderBy, { createdAt: "desc" });
    assert.equal(result.totalApplications, 1);
    assert.equal(result.salaryDocumentedCount, 1);
    assert.equal(result.coveragePercent, 100);
    assert.equal(result.recentOffersWithSalary.length, 1);
    assert.equal(result.recentOffersWithSalary[0].company, "Acme");
  });

  it("reports zero coverage for an empty pipeline", async () => {
    jobDelegate.findMany = async () => [];

    const service = new JobService();
    const result = await service.getRecentSalaryInsights("user-1");

    assert.equal(result.totalApplications, 0);
    assert.equal(result.coveragePercent, 0);
    assert.deepEqual(result.recentOffersWithSalary, []);
  });

  it("excludes offers with blank salary text from salary-backed offers", async () => {
    jobDelegate.findMany = async () => [
      {
        salaryRange: "   ",
        role: "Engineer",
        companyName: "Acme",
        status: "OFFER",
      },
      {
        salaryRange: "$100k",
        role: "Designer",
        companyName: "Beta",
        status: "OFFER",
      },
      {
        salaryRange: "$120k",
        role: "Manager",
        companyName: "Gamma",
        status: "APPLIED",
      },
    ];

    const service = new JobService();
    const result = await service.getRecentSalaryInsights("user-1");

    assert.equal(result.totalApplications, 3);
    assert.equal(result.salaryDocumentedCount, 2);
    assert.equal(result.coveragePercent, 67);
    assert.deepEqual(result.recentOffersWithSalary, [
      { company: "Beta", role: "Designer", compensation: "$100k" },
    ]);
    assert.match(result.advice, /Adding compensation figures/);
  });

  it("reports positive transparency advice once three salaries are documented", async () => {
    jobDelegate.findMany = async () => [
      { salaryRange: "$90k", role: "Engineer", companyName: "A", status: "APPLIED" },
      { salaryRange: "$100k", role: "Engineer", companyName: "B", status: "INTERVIEW" },
      { salaryRange: "$110k", role: "Engineer", companyName: "C", status: "OFFER" },
    ];

    const service = new JobService();
    const result = await service.getRecentSalaryInsights("user-1");

    assert.equal(result.salaryDocumentedCount, 3);
    assert.equal(result.coveragePercent, 100);
    assert.match(result.advice, /Good salary transparency/);
  });
});