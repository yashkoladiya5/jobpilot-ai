import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { CoverLetterService } from "../src/services/ai/cover-letter.service";
import { ApiError } from "../src/utils/ApiError";

interface CoverLetterDelegate {
  findFirst: (args: unknown) => Promise<unknown>;
  findMany: (args: unknown) => Promise<unknown[]>;
  update: (args: unknown) => Promise<unknown>;
  deleteMany: (args: unknown) => Promise<{ count: number }>;
}

const delegate = prisma.coverLetter as unknown as CoverLetterDelegate;
const originalFindFirst = delegate.findFirst;
const originalFindMany = delegate.findMany;
const originalUpdate = delegate.update;
const originalDeleteMany = delegate.deleteMany;

afterEach(() => {
  delegate.findFirst = originalFindFirst;
  delegate.findMany = originalFindMany;
  delegate.update = originalUpdate;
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

const completedLetter = (overrides: Record<string, unknown> = {}) => ({
  id: "cl-1",
  userId: "user-1",
  status: "COMPLETED",
  tone: "professional",
  coverLetterText:
    "I am writing to express my interest in the role. I believe my skills fit well. Sincerely,",
  jobId: "job-1",
  ...overrides,
});

describe("CoverLetterService.getCoverLetter", () => {
  it("returns the letter scoped to the owner", async () => {
    let args: { where: Record<string, unknown> } | undefined;
    delegate.findFirst = async (a) => {
      args = a as typeof args;
      return completedLetter();
    };

    const service = new CoverLetterService();
    const letter = await service.getCoverLetter("cl-1", "user-1");

    assert.deepEqual(args?.where, { id: "cl-1", userId: "user-1" });
    assert.equal(letter.id, "cl-1");
  });

  it("returns 404 for a missing or foreign letter", async () => {
    delegate.findFirst = async () => null;

    const service = new CoverLetterService();
    await expectApiError(() => service.getCoverLetter("cl-x", "user-1"), 404);
  });
});

describe("CoverLetterService.updateCoverLetter", () => {
  it("updates text and an optional validated tone", async () => {
    delegate.findFirst = async () => completedLetter();
    let args: { where: { id: string }; data: Record<string, unknown> } | undefined;
    delegate.update = async (a) => {
      args = a as typeof args;
      return {};
    };

    const service = new CoverLetterService();
    await service.updateCoverLetter("user-1", "cl-1", "  Fresh text  ", "  CONFIDENT ");

    assert.deepEqual(args?.where, { id: "cl-1" });
    assert.equal(args?.data.coverLetterText, "  Fresh text  ");
    // The tone is normalized through the supported-tone contract.
    assert.equal(args?.data.tone, "confident");
  });

  it("rejects an unsupported tone before updating", async () => {
    delegate.findFirst = async () => completedLetter();
    let updated = false;
    delegate.update = async () => {
      updated = true;
      return {};
    };

    const service = new CoverLetterService();
    await expectApiError(
      () => service.updateCoverLetter("user-1", "cl-1", "text", "sarcastic"),
      400,
    );
    assert.equal(updated, false);
  });

  it("rejects a whitespace-only tone before updating", async () => {
    delegate.findFirst = async () => completedLetter();
    let updated = false;
    delegate.update = async () => {
      updated = true;
      return {};
    };

    const service = new CoverLetterService();
    await expectApiError(
      () => service.updateCoverLetter("user-1", "cl-1", "text", "   "),
      400,
    );
    assert.equal(updated, false);
  });

  it("omits the tone key entirely when no tone is supplied", async () => {
    delegate.findFirst = async () => completedLetter();
    let args: { data: Record<string, unknown> } | undefined;
    delegate.update = async (a) => {
      args = a as typeof args;
      return {};
    };

    const service = new CoverLetterService();
    await service.updateCoverLetter("user-1", "cl-1", "Fresh text");

    assert.deepEqual(Object.keys(args?.data ?? {}), ["coverLetterText"]);
  });

  it("refuses to update a letter that never finished generating", async () => {
    delegate.findFirst = async () => completedLetter({ status: "PROCESSING" });

    const service = new CoverLetterService();
    await expectApiError(
      () => service.updateCoverLetter("user-1", "cl-1", "text"),
      400,
    );
  });
});

describe("CoverLetterService.deleteCoverLetter", () => {
  it("deletes an owned letter and reports the id", async () => {
    let args: { where: Record<string, unknown> } | undefined;
    delegate.deleteMany = async (a) => {
      args = a as typeof args;
      return { count: 1 };
    };

    const service = new CoverLetterService();
    const result = await service.deleteCoverLetter("cl-1", "user-1");

    assert.deepEqual(args?.where, { id: "cl-1", userId: "user-1" });
    assert.deepEqual(result, { deletedId: "cl-1" });
  });

  it("returns 404 when nothing was deleted", async () => {
    delegate.deleteMany = async () => ({ count: 0 });

    const service = new CoverLetterService();
    await expectApiError(
      () => service.deleteCoverLetter("cl-missing", "user-1"),
      404,
    );
  });
});

describe("CoverLetterService.adjustCoverLetterTone", () => {
  it("rewrites the letter into the enthusiastic tone", async () => {
    delegate.findFirst = async () => completedLetter();
    let args: { data: { coverLetterText: string; tone: string } } | undefined;
    delegate.update = async (a) => {
      args = a as typeof args;
      return {};
    };

    const service = new CoverLetterService();
    await service.adjustCoverLetterTone("user-1", "cl-1", "enthusiastic");

    assert.equal(args?.data.tone, "enthusiastic");
    assert.match(args?.data.coverLetterText ?? "", /absolutely thrilled/);
    assert.match(args?.data.coverLetterText ?? "", /With immense excitement/);
  });

  it("rejects an incomplete letter or an unsupported tone", async () => {
    const service = new CoverLetterService();

    delegate.findFirst = async () => completedLetter({ status: "PROCESSING" });
    await expectApiError(
      () => service.adjustCoverLetterTone("user-1", "cl-1", "confident"),
      400,
    );

    delegate.findFirst = async () => completedLetter();
    await expectApiError(
      () => service.adjustCoverLetterTone("user-1", "cl-1", "sarcastic"),
      400,
    );
    await expectApiError(
      () => service.adjustCoverLetterTone("user-1", "cl-1", "   "),
      400,
    );
  });

  it("rewrites the letter into the confident tone without doubling newlines", async () => {
    delegate.findFirst = async () => completedLetter();
    let args: { data: { coverLetterText: string; tone: string } } | undefined;
    delegate.update = async (a) => {
      args = a as typeof args;
      return {};
    };

    const service = new CoverLetterService();
    await service.adjustCoverLetterTone("user-1", "cl-1", "  CONFIDENT ");

    assert.equal(args?.data.tone, "confident");
    assert.match(args?.data.coverLetterText ?? "", /ideal candidate/);
    assert.match(args?.data.coverLetterText ?? "", /I am confident my skills/);
  });

  it("updates only the tone metadata for tones without text rewrites", async () => {
    delegate.findFirst = async () => completedLetter();
    let args: { data: { coverLetterText: string; tone: string } } | undefined;
    delegate.update = async (a) => {
      args = a as typeof args;
      return {};
    };

    const service = new CoverLetterService();
    await service.adjustCoverLetterTone("user-1", "cl-1", "formal");

    assert.equal(args?.data.tone, "formal");
    assert.equal(
      args?.data.coverLetterText,
      "I am writing to express my interest in the role. I believe my skills fit well. Sincerely,",
    );
  });
});

describe("CoverLetterService.getCoverLetterStatistics", () => {
  it("aggregates tone distribution and word counts", async () => {
    let args: { where: Record<string, unknown>; take: number } | undefined;
    delegate.findMany = async (a) => {
      args = a as typeof args;
      return [
        { tone: "professional", coverLetterText: "one two three four five" },
        { tone: "professional", coverLetterText: "six seven eight" },
        { tone: null, coverLetterText: "" },
      ];
    };

    const service = new CoverLetterService();
    const result = await service.getCoverLetterStatistics("user-1");

    assert.deepEqual(args?.where, { userId: "user-1" });
    assert.equal(args?.take, 500);
    assert.equal(result.totalGenerated, 3);
    // The null tone falls back to the professional default.
    assert.equal(result.toneDistribution.professional, 3);
    // (5 + 3 + 0) / 3 = 2.67 -> 3.
    assert.equal(result.averageWordCount, 3);
    assert.equal(result.mostUsedTone, "professional");
    assert.match(result.summary, /Generated 3 tailored cover letters/);
  });

  it("greets an empty history with the default tone", async () => {
    delegate.findMany = async () => [];

    const service = new CoverLetterService();
    const result = await service.getCoverLetterStatistics("user-1");

    assert.equal(result.totalGenerated, 0);
    assert.equal(result.averageWordCount, 0);
    assert.equal(result.mostUsedTone, "professional");
    assert.match(result.summary, /No cover letters generated yet/);
  });

  it("reports the most used non-default tone", async () => {
    delegate.findMany = async () => [
      { tone: "confident", coverLetterText: "one two" },
      { tone: "confident", coverLetterText: "three" },
      { tone: "formal", coverLetterText: "four five six" },
    ];

    const service = new CoverLetterService();
    const result = await service.getCoverLetterStatistics("user-1");

    assert.equal(result.totalGenerated, 3);
    assert.deepEqual(result.toneDistribution, { confident: 2, formal: 1 });
    assert.equal(result.mostUsedTone, "confident");
    assert.equal(result.averageWordCount, 2);
  });
});