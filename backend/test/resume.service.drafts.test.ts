import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import prisma from "../src/config/prisma";
import { ResumeService } from "../src/services/resume.service";
import { ApiError } from "../src/utils/ApiError";

interface Delegate {
  findFirst: (args: unknown) => Promise<unknown>;
  create: (args: unknown) => Promise<unknown>;
}

const delegate = prisma.resume as unknown as Delegate;
const originalFindFirst = delegate.findFirst;
const originalCreate = delegate.create;
const originalCopyFile = fs.promises.copyFile;
const originalUnlink = fs.promises.unlink;

afterEach(() => {
  delegate.findFirst = originalFindFirst;
  delegate.create = originalCreate;
  fs.promises.copyFile = originalCopyFile;
  fs.promises.unlink = originalUnlink;
});

const resumeRow = (overrides: Record<string, unknown> = {}) => ({
  id: "resume-1",
  userId: "user-1",
  fileName: "resume.pdf",
  filePath: "/tmp/resume.pdf",
  fileSize: 120000,
  mimeType: "application/pdf",
  createdAt: new Date("2026-01-01T00:00:00Z"),
  updatedAt: new Date("2026-06-01T00:00:00Z"),
  ...overrides,
});

const mockOwnedResume = (overrides: Record<string, unknown> = {}) => {
  delegate.findFirst = async () => resumeRow(overrides);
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

describe("ResumeService.getResumeQualityScore", () => {
  it("awards full marks to a well-sized PDF with a descriptive name", async () => {
    mockOwnedResume();

    const service = new ResumeService();
    const result = await service.getResumeQualityScore("user-1", "resume-1");

    // 40 base + 25 sweet-spot size + 20 PDF + 15 descriptive name = 100.
    assert.equal(result.qualityScore, 100);
    assert.equal(result.rating, "Excellent");
    assert.deepEqual(result.suggestions, ["Your resume format looks ATS-friendly."]);
  });

  it("flags a small untitled DOCX with actionable suggestions", async () => {
    mockOwnedResume({
      fileName: "untitled.docx",
      fileSize: 30000,
      mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });

    const service = new ResumeService();
    const result = await service.getResumeQualityScore("user-1", "resume-1");

    // 40 base + 10 small + 15 DOCX + 0 untitled name = 65 -> Good.
    assert.equal(result.qualityScore, 65);
    assert.equal(result.rating, "Good");
    assert.equal(result.suggestions.length, 4);
    assert.ok(result.suggestions.some((s) => s.includes("PDF")));
    assert.ok(result.suggestions.some((s) => s.includes("Rename")));
  });
});

describe("ResumeService.generateShareableLink", () => {
  it("bounds the requested lifetime and emits a CSPRNG token link", async () => {
    mockOwnedResume();

    const service = new ResumeService();
    const clamped = await service.generateShareableLink("user-1", "resume-1", 0);
    assert.match(clamped.message, /valid for 1 days/);
    assert.ok(clamped.shareableLink.startsWith("https://jobpilot.ai/shared/resume/"));
    // 24 random bytes encoded as base64url is 32 characters.
    const token = clamped.shareableLink.split("/").pop() ?? "";
    assert.equal(token.length, 32);

    const longLived = await service.generateShareableLink("user-1", "resume-1", 999);
    assert.match(longLived.message, /valid for 365 days/);

    const nonFinite = await service.generateShareableLink("user-1", "resume-1", Number.NaN);
    assert.match(nonFinite.message, /valid for 7 days/);
  });
});

describe("ResumeService.trackResumeView and translateResume", () => {
  it("defaults the view source to direct_link", async () => {
    mockOwnedResume();

    const service = new ResumeService();
    const fallback = await service.trackResumeView("user-1", "resume-1", "");
    assert.equal(fallback.source, "direct_link");
    assert.match(fallback.message, /from source: direct_link/);
    assert.ok(fallback.totalViewsMock >= 1 && fallback.totalViewsMock <= 100);

    const named = await service.trackResumeView("user-1", "resume-1", "linkedin");
    assert.equal(named.source, "linkedin");
  });

  it("translates supported languages and rejects the rest", async () => {
    mockOwnedResume();

    const service = new ResumeService();
    const spanish = await service.translateResume("user-1", "resume-1", "Spanish");
    assert.match(spanish.translatedContent, /^RESUMEN:/);
    assert.match(spanish.message, /translated into Spanish/);

    const french = await service.translateResume("user-1", "resume-1", "french");
    assert.match(french.translatedContent, /^RÉSUMÉ:/);

    const padded = await service.translateResume("user-1", "resume-1", "  Spanish  ");
    assert.equal(padded.targetLanguage, "Spanish");
    assert.match(padded.translatedContent, /^RESUMEN:/);
    assert.match(padded.message, /translated into Spanish/);

    const upper = await service.translateResume("user-1", "resume-1", "GERMAN");
    assert.match(upper.translatedContent, /^\[Translated to GERMAN\]:/);

    await expectApiError(
      () => service.translateResume("user-1", "resume-1", "klingon"),
      400,
    );
    await expectApiError(
      () => service.translateResume("user-1", "resume-1", "   "),
      400,
    );
    await expectApiError(
      () => service.translateResume("user-1", "resume-1", 42 as unknown as string),
      400,
    );
  });
});

describe("ResumeService.generateResumeVariations", () => {
  it("sanitizes the variation into the copied file path", async () => {
    const copied: [string, string][] = [];
    fs.promises.copyFile = async (from, to) => {
      copied.push([String(from), String(to)]);
    };
    mockOwnedResume();
    let args: { data: Record<string, unknown> } | undefined;
    delegate.create = async (a) => {
      args = a as typeof args;
      return { id: "res-var" };
    };

    const service = new ResumeService();
    await service.generateResumeVariations("user-1", "resume-1", "  Technical  ");

    assert.equal(copied.length, 1);
    assert.match(copied[0][1], /^\/tmp\/resume\.pdf_var_technical_\d+$/);
    assert.equal(args?.data.fileName, "resume.pdf (Technical variation)");
    assert.equal(args?.data.filePath, copied[0][1]);
  });

  it("strips path traversal characters from the variation token", async () => {
    fs.promises.copyFile = async () => undefined;
    mockOwnedResume();
    let filePath: string | undefined;
    delegate.create = async (a) => {
      filePath = (a as { data: { filePath: string } }).data.filePath;
      return { id: "res-var" };
    };

    const service = new ResumeService();
    await service.generateResumeVariations("user-1", "resume-1", "../../etc");

    // The traversal collapses to the safe token "etc" inside the file name.
    assert.match(filePath ?? "", /\/tmp\/resume\.pdf_var_etc_\d+$/);
    assert.equal(filePath?.includes(".."), false);
  });

  it("rejects blank or unusable variation types", async () => {
    mockOwnedResume();
    const service = new ResumeService();
    await expectApiError(
      () => service.generateResumeVariations("user-1", "resume-1", "   "),
      400,
    );
    await expectApiError(
      () => service.generateResumeVariations("user-1", "resume-1", "!!!"),
      400,
    );
  });

  it("removes the copied file when the record create fails", async () => {
    const unlinked: string[] = [];
    fs.promises.copyFile = async () => undefined;
    fs.promises.unlink = async (path) => {
      unlinked.push(String(path));
    };
    mockOwnedResume();
    delegate.create = async () => {
      throw new Error("db write failed");
    };

    const service = new ResumeService();
    await assert.rejects(
      () => service.generateResumeVariations("user-1", "resume-1", "creative"),
      /db write failed/,
    );
    assert.equal(unlinked.length, 1);
    assert.match(unlinked[0], /_var_creative_\d+$/);
  });
});

describe("ResumeService keyword match and missing keyword reports", () => {
  it("partitions matched and missing keywords with a percentage", async () => {
    mockOwnedResume();

    const service = new ResumeService();
    const result = await service.analyzeMissingKeywords(
      "user-1",
      "resume-1",
      "We need a React developer with Python, AWS, Docker and leadership skills for our team.",
    );

    // The mock resume covers React and leadership.
    assert.deepEqual(result.matchedKeywords, ["react", "leadership"]);
    assert.deepEqual(result.missingKeywords, ["python", "aws", "docker"]);
    assert.equal(result.matchPercentage, 40);
    assert.match(result.recommendation, /python, aws, docker/);
  });

  it("returns a perfect match for a job description without known keywords", async () => {
    mockOwnedResume();

    const service = new ResumeService();
    const result = await service.analyzeMissingKeywords(
      "user-1",
      "resume-1",
      "Looking for a friendly barista who loves coffee and great customer service.",
    );

    assert.equal(result.matchPercentage, 100);
    assert.deepEqual(result.missingKeywords, []);
    assert.match(result.recommendation, /contains all the core keywords/);
  });

  it("rejects job descriptions that are too short", async () => {
    mockOwnedResume();
    const service = new ResumeService();
    await expectApiError(
      () => service.matchResumeKeywords("user-1", "resume-1", "too short"),
      400,
    );
    await expectApiError(
      () => service.analyzeMissingKeywords("user-1", "resume-1", "too short"),
      400,
    );
  });

  it("reports the bonus keyword and partial coverage", async () => {
    mockOwnedResume();

    const service = new ResumeService();
    const result = await service.matchResumeKeywords(
      "user-1",
      "resume-1",
      "Join us as a React engineer working with Node.js, GraphQL and SQL on modern platforms.",
    );

    // Required: react, node.js, sql, graphql; the mock resume covers react and sql.
    assert.deepEqual(result.matchedKeywords, ["react", "sql"]);
    assert.deepEqual(result.missingKeywords, ["node.js", "graphql"]);
    assert.deepEqual(result.bonusKeywords, ["graphql"]);
    assert.equal(result.matchPercentage, 50);
  });
});

describe("ResumeService parse, summary and ATS formatting helpers", () => {
  it("parses sections and suggests the missing recommended ones", async () => {
    mockOwnedResume();

    const service = new ResumeService();
    const result = await service.parseResumeSections("user-1", "resume-1");

    assert.equal(result.totalSections, 5);
    assert.deepEqual(result.missingRecommendedSections, ["Projects", "Certifications"]);
  });

  it("scores ATS formatting by file type", async () => {
    const service = new ResumeService();

    mockOwnedResume();
    const pdf = await service.generateResumeATSFormattingTips("user-1", "resume-1");
    // Three of four checks pass for a PDF (tables warning only).
    assert.equal(pdf.atsFormattingScore, 75);

    mockOwnedResume({ mimeType: "text/plain" });
    const plain = await service.generateResumeATSFormattingTips("user-1", "resume-1");
    // The file-type check now warns: two of four pass.
    assert.equal(plain.atsFormattingScore, 50);
  });

  it("exports JSON metadata with the latest analysis score", async () => {
    mockOwnedResume({ resumeAnalyses: [{ atsScore: 88 }] });

    const service = new ResumeService();
    const exported = await service.exportResumeAsJson("user-1", "resume-1");

    assert.equal(exported.metadata.latestScore, 88);
    assert.deepEqual(exported.metadata.lastUpdated, new Date("2026-06-01T00:00:00Z"));
  });

  it("reports the resume version history with the current entry active", async () => {
    mockOwnedResume();

    const service = new ResumeService();
    const history = await service.getResumeVersionHistory("user-1", "resume-1");

    assert.equal(history.totalVersions, 3);
    assert.equal(history.history[0].isActive, true);
    assert.match(history.history[0].version, /Current/);
  });
});