import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { ResumeService } from "../src/services/resume.service";
import { ApiError } from "../src/utils/ApiError";

interface Delegate {
  findUnique: (args: unknown) => Promise<unknown>;
}

const delegate = prisma.resume as unknown as Delegate;
const originalFindUnique = delegate.findUnique;

afterEach(() => {
  delegate.findUnique = originalFindUnique;
});

const ownedResume = () => ({ id: "resume-1", userId: "user-1" });
const mockOwnedResume = (resume: unknown = ownedResume()) => {
  delegate.findUnique = async () => resume;
};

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

describe("ResumeService.analyzeTone", () => {
  it("classifies confident, aggressive, passive and neutral documents", async () => {
    mockOwnedResume();

    const service = new ResumeService();
    const confident = await service.analyzeTone(
      "user-1",
      "resume-1",
      "I led and achieved results. I delivered projects and spearheaded teams.",
    );
    assert.equal(confident.primaryTone, "Confident");
    assert.equal(confident.metrics.confidentLanguageScore, 4);

    const aggressive = await service.analyzeTone(
      "user-1",
      "resume-1",
      "I crushed targets and dominated markets. I always demanded more and never forced.",
    );
    assert.equal(aggressive.primaryTone, "Aggressive");
    assert.equal(aggressive.metrics.aggressiveLanguageScore, 6);

    const passive = await service.analyzeTone(
      "user-1",
      "resume-1",
      "The work was done by the team and was reviewed by managers. It was completed.",
    );
    assert.equal(passive.primaryTone, "Passive");
    assert.equal(passive.metrics.passiveLanguageScore, 5);

    const neutral = await service.analyzeTone(
      "user-1",
      "resume-1",
      "The report was reviewed by the team regularly and often shared.",
    );
    assert.equal(neutral.primaryTone, "Neutral");
  });

  it("rejects too-short text and foreign resumes", async () => {
    mockOwnedResume();
    const service = new ResumeService();
    await expectApiError(
      () => service.analyzeTone("user-1", "resume-1", "Too short"),
      400,
    );

    mockOwnedResume({ id: "resume-1", userId: "other-user" });
    await expectApiError(
      () => service.analyzeTone("user-1", "resume-1", "A long enough document to analyze tone."),
      404,
    );
  });
});

describe("ResumeService.calculateKeywordDensity with regex-special keywords", () => {
  it("counts c++, node.js and parenthesized keywords literally", async () => {
    mockOwnedResume();

    const service = new ResumeService();
    const result = (await service.calculateKeywordDensity(
      "user-1",
      "resume-1",
      "Experience with C++ and node.js and c++ services. (remote) friendly.",
      ["C++", "node.js", "(remote)"],
    )) as {
      densityReport: { keyword: string; count: number }[];
    };

    const counts = new Map(
      result.densityReport.map((entry) => [entry.keyword, entry.count]),
    );
    // "c++" used to throw a 500 from new RegExp; it now matches literally.
    assert.equal(counts.get("C++"), 2);
    assert.equal(counts.get("node.js"), 1);
    assert.equal(counts.get("(remote)"), 1);
  });

  it("still applies word boundaries to plain keywords", async () => {
    mockOwnedResume();

    const service = new ResumeService();
    const result = (await service.calculateKeywordDensity(
      "user-1",
      "resume-1",
      "A react developer who likes reactive programming.",
      ["react"],
    )) as { densityReport: { keyword: string; count: number }[] };

    // The boundary keeps "react" from counting inside "reactive".
    assert.equal(result.densityReport[0].count, 1);
  });
});

describe("ResumeService.calculateActionVerbDensity", () => {
  it("counts action verbs and flags a strong density", async () => {
    mockOwnedResume();

    const service = new ResumeService();
    const result = (await service.calculateActionVerbDensity(
      "user-1",
      "resume-1",
      "Achieved growth and launched products while managed teams.",
    )) as {
      totalWords: number;
      actionVerbCount: number;
      foundVerbs: { verb: string; count: number }[];
      advice: string;
    };

    assert.equal(result.totalWords, 8);
    assert.equal(result.actionVerbCount, 3);
    assert.deepEqual(
      result.foundVerbs.map((v) => v.verb).sort(),
      ["achieved", "launched", "managed"],
    );
    // 3/8 = 37.5%, well above the 2.5% strong threshold.
    assert.match(result.advice, /Excellent use/);
  });

  it("advises action verbs when the density is low", async () => {
    mockOwnedResume();

    const service = new ResumeService();
    const result = (await service.calculateActionVerbDensity(
      "user-1",
      "resume-1",
      "Team member doing tasks in a structured environment every single day.",
    )) as { actionVerbCount: number; advice: string };

    assert.equal(result.actionVerbCount, 0);
    assert.match(result.advice, /Try replacing passive language/);
  });

  it("rejects empty text", async () => {
    mockOwnedResume();
    const service = new ResumeService();
    await expectApiError(
      () => service.calculateActionVerbDensity("user-1", "resume-1", "   "),
      400,
    );
  });
});

describe("ResumeService.calculateReadTime", () => {
  const words = (count: number) =>
    Array.from({ length: count }, (_, i) => `w${i}`).join(" ");

  it("formats the reading time at 238 words per minute", async () => {
    mockOwnedResume();

    const service = new ResumeService();
    // 238 words is exactly one minute.
    const oneMinute = (await service.calculateReadTime(
      "user-1",
      "resume-1",
      words(238),
    )) as { formattedTime: string; estimatedReadTimeSeconds: number; advice: string };
    assert.equal(oneMinute.estimatedReadTimeSeconds, 60);
    assert.equal(oneMinute.formattedTime, "1 min 0 sec");
    assert.match(oneMinute.advice, /ideal for a quick scan/);

    // 600 words -> 151 seconds -> "2 min 31 sec", flagged as too long.
    const long = (await service.calculateReadTime(
      "user-1",
      "resume-1",
      words(600),
    )) as { formattedTime: string; estimatedReadTimeSeconds: number; advice: string };
    assert.equal(long.estimatedReadTimeSeconds, 151);
    assert.equal(long.formattedTime, "2 min 31 sec");
    assert.match(long.advice, /might be too long/);

    // 10 words -> 3 seconds, flagged as too short.
    const short = (await service.calculateReadTime(
      "user-1",
      "resume-1",
      words(10),
    )) as { formattedTime: string; advice: string };
    assert.equal(short.formattedTime, "3 sec");
    assert.match(short.advice, /might be too short/);
  });

  it("promotes a rounded 60 seconds into one minute", async () => {
    mockOwnedResume();

    const service = new ResumeService();
    // 237 words is 0.996 minutes -> rounds to 60 seconds.
    const result = (await service.calculateReadTime(
      "user-1",
      "resume-1",
      words(237),
    )) as { formattedTime: string; estimatedReadTimeSeconds: number };

    assert.equal(result.estimatedReadTimeSeconds, 60);
    assert.equal(result.formattedTime, "1 min 0 sec");

    // 476 words is exactly 120 seconds, which is still inside the ideal band.
    const ideal = (await service.calculateReadTime(
      "user-1",
      "resume-1",
      words(476),
    )) as { formattedTime: string; advice: string };
    assert.equal(ideal.formattedTime, "2 min 0 sec");
    assert.match(ideal.advice, /ideal for a quick scan/);
  });

  it("rejects empty text", async () => {
    mockOwnedResume();
    const service = new ResumeService();
    await expectApiError(
      () => service.calculateReadTime("user-1", "resume-1", ""),
      400,
    );
  });
});