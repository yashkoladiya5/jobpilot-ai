import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import prisma from "../src/config/prisma";
import { MatchingService } from "../src/services/ai/matching.service";
import { ApiError } from "../src/utils/ApiError";

interface JobDelegate {
  create: (args: unknown) => Promise<{ id: string }>;
  update: (args: unknown) => Promise<unknown>;
}

interface ResumeDelegate {
  findFirst: (args: unknown) => Promise<unknown>;
}

const jobDelegate = prisma.jobAnalysis as unknown as JobDelegate;
const resumeDelegate = prisma.resume as unknown as ResumeDelegate;
const originalJobCreate = jobDelegate.create;
const originalJobUpdate = jobDelegate.update;
const originalResumeFindFirst = resumeDelegate.findFirst;
let tempDir: string | null = null;

afterEach(async () => {
  jobDelegate.create = originalJobCreate;
  jobDelegate.update = originalJobUpdate;
  resumeDelegate.findFirst = originalResumeFindFirst;
  if (tempDir) {
    await rm(tempDir, { recursive: true, force: true });
    tempDir = null;
  }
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

const writeResume = async (content: string): Promise<string> => {
  tempDir = await mkdtemp(join(tmpdir(), "jobpilot-matching-"));
  const filePath = join(tempDir, "resume.txt");
  await writeFile(filePath, content, "utf8");
  resumeDelegate.findFirst = async () => ({
    id: "res-1",
    userId: "user-1",
    fileName: "resume.txt",
    filePath,
  });
  return filePath;
};

describe("MatchingService.matchResumeAndJob validation", () => {
  it("rejects blank and oversized descriptions before touching storage", async () => {
    let lookedUp = false;
    resumeDelegate.findFirst = async () => {
      lookedUp = true;
      return null;
    };
    const service = new MatchingService();

    await expectApiError(() => service.matchResumeAndJob("user-1", "res-1", "   "), 400);
    await expectApiError(
      () => service.matchResumeAndJob("user-1", "res-1", "x".repeat(60_001)),
      400,
    );
    assert.equal(lookedUp, false);
  });

  it("marks the analysis FAILED when generation fails", async () => {
    const filePath = await writeResume("Experienced TypeScript engineer.");
    let createdData: Record<string, unknown> | undefined;
    let updatedData: Record<string, unknown> | undefined;
    jobDelegate.create = async (args) => {
      createdData = (args as { data: Record<string, unknown> }).data;
      return { id: "ja-1" };
    };
    jobDelegate.update = async (args) => {
      updatedData = (args as { data: Record<string, unknown> }).data;
      return {};
    };

    const service = new MatchingService();
    await expectApiError(
      () => service.matchResumeAndJob("user-1", "res-1", "We need a Node.js developer."),
      500,
    );

    assert.equal(createdData?.jobDescription, "We need a Node.js developer.");
    assert.equal(createdData?.status, "PROCESSING");
    assert.equal(updatedData?.status, "FAILED");
    assert.match(String(updatedData?.errorMessage), /GEMINI_API_KEY/);
    assert.ok(filePath.length > 0);
  });
});

describe("MatchingService.predictWorkStyleFit", () => {
  it("reports a neutral message when neither side has recognized signals", async () => {
    await writeResume("Chef with pastry experience.");
    const service = new MatchingService();
    const result = await service.predictWorkStyleFit(
      "user-1",
      "res-1",
      "Bakery values artisan craft.",
    );

    assert.equal(result.fitPercent, 0);
    assert.equal(result.alignedDimensions, 0);
    assert.equal(result.scores.length, 6);
    assert.match(result.message, /No clear work-style signals/);
  });

  it("lists company dimensions the resume does not evidence as gaps", async () => {
    await writeResume("Chef with pastry experience.");
    const service = new MatchingService();
    const result = await service.predictWorkStyleFit(
      "user-1",
      "res-1",
      "Remote-first distributed team.",
    );

    assert.ok(result.fitPercent === 0);
    assert.match(result.message, /Company emphasizes/);
    assert.ok(result.message.includes("remote-first"));
    assert.ok(result.message.includes("collaboration"));
  });

  it("recognizes aligned dimensions and ignores non-string values input", async () => {
    await writeResume("Remote team player who mentors and ships quickly.");
    const service = new MatchingService();
    const result = await service.predictWorkStyleFit(
      "user-1",
      "res-1",
      "Remote team that values mentoring and shipping fast.",
    );

    assert.ok(result.alignedDimensions >= 3);
    assert.ok(result.fitPercent >= 50);
    assert.match(result.message, /Strong work-style overlap/);
    assert.equal(result.resumeId, "res-1");
    assert.ok(!Number.isNaN(Date.parse(result.predictedAt)));

    await expectApiError(
      () => service.predictWorkStyleFit("user-1", "res-1", null as unknown as string),
      400,
    );
  });
});
