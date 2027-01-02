import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { JobAnalysisService } from "../src/services/ai/job-analysis.service";
import { ApiError } from "../src/utils/ApiError";
import { SUPPORTED_COVER_LETTER_TONES } from "../src/constants";

interface JobDelegate {
  findFirst: (args: unknown) => Promise<unknown>;
  findMany: (args: unknown) => Promise<unknown[]>;
  deleteMany: (args: unknown) => Promise<{ count: number }>;
}

const delegate = prisma.jobAnalysis as unknown as JobDelegate;
const originalFindFirst = delegate.findFirst;
const originalFindMany = delegate.findMany;
const originalDeleteMany = delegate.deleteMany;

afterEach(() => {
  delegate.findFirst = originalFindFirst;
  delegate.findMany = originalFindMany;
  delegate.deleteMany = originalDeleteMany;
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

describe("JobAnalysisService.getAnalysisById", () => {
  it("returns the analysis scoped to the owner", async () => {
    let args: { where: Record<string, unknown> } | undefined;
    delegate.findFirst = async (a) => {
      args = a as typeof args;
      return { id: "ja-1", userId: "user-1" };
    };

    const service = new JobAnalysisService();
    const analysis = await service.getAnalysisById("ja-1", "user-1");

    assert.deepEqual(args?.where, { id: "ja-1", userId: "user-1" });
    assert.equal(analysis.id, "ja-1");
  });

  it("returns 404 for a missing or foreign analysis", async () => {
    delegate.findFirst = async () => null;

    const service = new JobAnalysisService();
    await expectApiError(() => service.getAnalysisById("ja-x", "user-1"), 404);
  });
});

describe("JobAnalysisService.getUserAnalyses", () => {
  it("lists the bounded newest-first history with job details", async () => {
    let args: {
      where: Record<string, unknown>;
      orderBy: unknown;
      take: number;
      include: unknown;
    } | undefined;
    delegate.findMany = async (a) => {
      args = a as typeof args;
      return [];
    };

    const service = new JobAnalysisService();
    await service.getUserAnalyses("user-1");

    assert.deepEqual(args?.where, { userId: "user-1" });
    assert.deepEqual(args?.orderBy, { createdAt: "desc" });
    assert.equal(args?.take, 200);
    // The list includes the job summary the UI renders.
    assert.deepEqual(args?.include, {
      job: { select: { id: true, companyName: true, role: true } },
    });
  });
});

describe("JobAnalysisService.deleteJobAnalysis", () => {
  it("deletes an owned analysis", async () => {
    let args: { where: Record<string, unknown> } | undefined;
    delegate.deleteMany = async (a) => {
      args = a as typeof args;
      return { count: 1 };
    };

    const service = new JobAnalysisService();
    await service.deleteJobAnalysis("ja-1", "user-1");

    assert.deepEqual(args?.where, { id: "ja-1", userId: "user-1" });
  });

  it("returns 404 when nothing was deleted", async () => {
    delegate.deleteMany = async () => ({ count: 0 });

    const service = new JobAnalysisService();
    await expectApiError(
      () => service.deleteJobAnalysis("ja-missing", "user-1"),
      404,
    );
  });
});

describe("JobAnalysisService.rewriteCoverLetterTone", () => {
  const letter = "Dear hiring manager, I am excited to apply for the role. ".repeat(3);

  it("accepts every canonical tone the routes allow and normalizes input", async () => {
    const service = new JobAnalysisService();
    for (const tone of SUPPORTED_COVER_LETTER_TONES) {
      const result = await service.rewriteCoverLetterTone(
        "user-1",
        letter,
        `  ${tone.toUpperCase()} `,
      );
      assert.equal(result.requestedTone, tone);
      assert.match(result.message, new RegExp(`in a ${tone} tone`));
      assert.ok(result.rewrittenCoverLetter.length > 0);
    }
  });

  it("rejects legacy tone names and non-string input with a 400", async () => {
    const service = new JobAnalysisService();
    for (const tone of ["direct", "creative", "sarcastic", "", undefined, 42]) {
      await expectApiError(
        () => service.rewriteCoverLetterTone(
          "user-1",
          letter,
          tone as string,
        ),
        400,
      );
    }
  });

  it("rejects letters shorter than the 50-character minimum", async () => {
    const service = new JobAnalysisService();
    await expectApiError(
      () => service.rewriteCoverLetterTone("user-1", "  too short  ", "professional"),
      400,
    );
    await expectApiError(
      () => service.rewriteCoverLetterTone("user-1", 123 as unknown as string, "professional"),
      400,
    );
  });

  it("echoes a bounded preview of the letter rather than the guard text", async () => {
    const service = new JobAnalysisService();
    const result = await service.rewriteCoverLetterTone(
      "user-1",
      letter,
      "formal",
    );
    assert.ok(
      result.rewrittenCoverLetter.includes(
        `based on the prompt: ${letter.substring(0, 50)}...`,
      ),
    );
  });
});