import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { DashboardService } from "../src/services/dashboard.service";

interface JobDelegate {
  findMany: (args: unknown) => Promise<unknown[]>;
}

const delegate = prisma.jobApplication as unknown as JobDelegate;
const originalFindMany = delegate.findMany;

afterEach(() => {
  delegate.findMany = originalFindMany;
});

describe("DashboardService.getSkillGapAnalysis", () => {
  const runWith = async (roles: Array<string | null>) => {
    let args: Record<string, unknown> | undefined;
    delegate.findMany = async (a) => {
      args = a as Record<string, unknown>;
      return roles.map((role) => ({ role }));
    };
    const result = await new DashboardService().getSkillGapAnalysis("user-1");
    return { result, args };
  };

  it("reports no data without applications", async () => {
    const { result, args } = await runWith([]);

    assert.deepEqual(args?.select, { role: true });
    assert.equal(args?.take, 20);
    assert.deepEqual(result.missingSkills, []);
    assert.deepEqual(result.recommendations, []);
    assert.match(result.message, /No applications found/);
  });

  it("flags container and API skills for engineering roles", async () => {
    const { result } = await runWith(["Backend Engineer"]);

    assert.deepEqual(result.missingSkills, [
      { skill: "Docker / Kubernetes", frequency: "High" },
      { skill: "GraphQL", frequency: "Medium" },
    ]);
    assert.deepEqual(result.recommendations, [
      "Consider taking a short course on containerization.",
    ]);
  });

  it("flags leadership skills for manager roles and combines both scopes", async () => {
    const manager = await runWith(["Product Manager"]);
    assert.deepEqual(manager.result.missingSkills, [
      { skill: "Agile/Scrum Certification", frequency: "High" },
      { skill: "Conflict Resolution", frequency: "Medium" },
    ]);

    const combined = await runWith(["Developer", "Product Manager"]);
    assert.equal(combined.result.missingSkills.length, 4);
    assert.equal(combined.result.recommendations.length, 2);
  });

  it("falls back to a general productivity recommendation for other roles", async () => {
    const { result } = await runWith([null, "Sales Representative"]);

    assert.deepEqual(result.missingSkills, [
      { skill: "Advanced Excel", frequency: "Low" },
    ]);
    assert.deepEqual(result.recommendations, ["Review general productivity tools."]);
  });
});
