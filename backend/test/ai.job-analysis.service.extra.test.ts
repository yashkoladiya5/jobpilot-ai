import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { JobAnalysisService } from "../src/services/ai/job-analysis.service";
import { ApiError } from "../src/utils/ApiError";

interface JobAnalysisDelegate {
  findMany: (args: unknown) => Promise<unknown[]>;
}

interface GeminiModule {
  generateText: (prompt: string) => Promise<string>;
}

const delegate = prisma.jobAnalysis as unknown as JobAnalysisDelegate;
const geminiClient = require("../src/services/ai/gemini.client") as GeminiModule;
const originalFindMany = delegate.findMany;
const originalGenerateText = geminiClient.generateText;

afterEach(() => {
  delegate.findMany = originalFindMany;
  geminiClient.generateText = originalGenerateText;
});

const expectApiError = async (
  run: () => Promise<unknown>,
  statusCode: number,
): Promise<void> => {
  await assert.rejects(run, (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.statusCode, statusCode);
    return true;
  });
};

describe("JobAnalysisService.getJobAnalysisSummary", () => {
  it("counts prototype-named skills as ordinary Map entries", async () => {
    delegate.findMany = async () => [
      {
        status: "COMPLETED",
        resumeMatchScore: 80,
        requiredSkills: ["constructor", "__proto__", "React", "React", "  "],
      },
      {
        status: "COMPLETED",
        resumeMatchScore: 70,
        requiredSkills: ["toString", "React"],
      },
      { status: "FAILED", requiredSkills: ["Ignored"], resumeMatchScore: 100 },
    ];

    const service = new JobAnalysisService();
    const result = await service.getJobAnalysisSummary("user-1");

    assert.equal(result.totalAnalyses, 3);
    assert.equal(result.completedCount, 2);
    assert.equal(result.averageMatchScore, 75);
    const counts = Object.fromEntries(
      result.topInDemandSkills.map((entry) => [entry.skill, entry.count]),
    );
    assert.equal(counts.React, 3);
    assert.equal(counts.constructor, 1);
    assert.equal(counts.__proto__, 1);
    assert.equal(counts.toString, 1);
    assert.equal(counts.Ignored, undefined);
    assert.equal(result.topInDemandSkills[0].skill, "React");
  });

  it("reports an unanalyzed account without inventing a score", async () => {
    delegate.findMany = async () => [];

    const service = new JobAnalysisService();
    const result = await service.getJobAnalysisSummary("user-1");

    assert.equal(result.totalAnalyses, 0);
    assert.equal(result.averageMatchScore, null);
    assert.deepEqual(result.topInDemandSkills, []);
    assert.match(result.summary, /No job analyses performed yet/);
  });
});

describe("JobAnalysisService.estimateSeniority", () => {
  it("recognizes singular and plural year requirements", async () => {
    const service = new JobAnalysisService();
    const entry = await service.estimateSeniority(
      "user-1",
      "Entry level role requiring 1 year of JavaScript experience.",
    );
    assert.equal(entry.highestYearsRequired, 1);
    assert.equal(entry.estimatedLevel, "entry");
    assert.equal(entry.confidence, "high");

    const lead = await service.estimateSeniority(
      "user-1",
      "We need 10+ years of experience leading platform teams.",
    );
    assert.equal(lead.highestYearsRequired, 10);
    assert.equal(lead.estimatedLevel, "lead");
  });

  it("falls back to cue weighting when no year count is present", async () => {
    const service = new JobAnalysisService();
    const result = await service.estimateSeniority(
      "user-1",
      "Co-op candidates welcome.",
    );
    assert.equal(result.highestYearsRequired, null);
    assert.equal(result.estimatedLevel, "intern");
    assert.equal(result.confidence, "medium");
  });

  it("rejects blank descriptions", async () => {
    const service = new JobAnalysisService();
    await expectApiError(() => service.estimateSeniority("user-1", "   "), 400);
  });

  it("does not treat internal or misleading text as intern/lead cues", async () => {
    const service = new JobAnalysisService();
    const result = await service.estimateSeniority(
      "user-1",
      "Build internal tooling and write misleading dashboards for the team.",
    );
    assert.equal(result.matchedSignals.includes("intern"), false);
    assert.equal(result.matchedSignals.includes("lead"), false);
    assert.equal(result.estimatedLevel, "entry");
  });
});

describe("JobAnalysisService.generateResignationLetter", () => {
  it("sanitizes echoed fields, bounds lengths and trims tones", async () => {
    let promptReceived = "";
    geminiClient.generateText = async (prompt) => {
      promptReceived = prompt;
      return "Dear manager, I resign.";
    };

    const service = new JobAnalysisService();
    const result = await service.generateResignationLetter("user-1", {
      companyName: `  Acme\u0000 Corp ${"x".repeat(300)}  `,
      lastDay: " 2026-12-31 ",
      reason: "  Growing\u0007 out of role  ",
      tone: "  friendly  ",
    });

    assert.equal(result.companyName.includes("\u0000"), false);
    assert.equal(result.companyName.length, 200);
    assert.equal(result.companyName, result.companyName.trim());
    assert.equal(result.lastDay, "2026-12-31");
    assert.equal(result.tone, "friendly");
    assert.match(promptReceived, /Write a friendly resignation letter/);
    assert.match(promptReceived, /Growing\s+out of role/);
  });

  it("falls back to professional for non-string or invalid tones", async () => {
    geminiClient.generateText = async () => "Letter";
    const service = new JobAnalysisService();

    for (const tone of [null, 42, "!!!", "a", "   "]) {
      const result = await service.generateResignationLetter("user-1", {
        companyName: "Acme",
        lastDay: "2026-12-31",
        tone: tone as unknown as string,
      });
      assert.equal(result.tone, "professional", `tone=${String(tone)}`);
      assert.equal(result.resignationLetter, "Letter");
    }
  });

  it("rejects blank required fields and control-only sanitized values", async () => {
    const service = new JobAnalysisService();
    await expectApiError(
      () =>
        service.generateResignationLetter("user-1", {
          companyName: "   ",
          lastDay: "2026-01-01",
        }),
      400,
    );
    await expectApiError(
      () =>
        service.generateResignationLetter("user-1", {
          companyName: "Acme",
          lastDay: "\u0000\u0001",
        }),
      400,
    );
    await expectApiError(
      () =>
        service.generateResignationLetter("user-1", {
          companyName: 123 as unknown as string,
          lastDay: "2026-01-01",
        }),
      400,
    );
  });
});

describe("JobAnalysisService.scoreRemoteFriendliness", () => {
  it("clamps scores at both ends and labels the result", async () => {
    const service = new JobAnalysisService();
    const remote = await service.scoreRemoteFriendliness(
      "user-1",
      "Fully remote async role, work from home anywhere.",
    );
    assert.equal(remote.score, 100);
    assert.equal(remote.label, "remote-friendly");
    assert.ok(remote.positiveSignalsFound.includes("fully remote"));

    const onsite = await service.scoreRemoteFriendliness(
      "user-1",
      "On-site five days a week in the office.",
    );
    assert.equal(onsite.score, 0);
    assert.equal(onsite.label, "office-based");
    assert.ok(onsite.officeRequirementsFound.includes("on-site"));
  });

  it("rejects blank descriptions", async () => {
    const service = new JobAnalysisService();
    await expectApiError(() => service.scoreRemoteFriendliness("user-1", ""), 400);
  });

  it("does not count remote-looking substrings as remote signals", async () => {
    const service = new JobAnalysisService();
    const result = await service.scoreRemoteFriendliness(
      "user-1",
      "An extraordinary role with remoter islands and hybridized process.",
    );
    assert.equal(result.positiveSignalsFound.includes("remote"), false);
    assert.equal(result.positiveSignalsFound.includes("hybrid"), false);
    assert.equal(result.score, 30);
    assert.equal(result.label, "office-based");
  });
});
