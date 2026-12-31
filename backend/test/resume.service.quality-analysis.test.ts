import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { ResumeService } from "../src/services/resume.service";
import { ApiError } from "../src/utils/ApiError";

interface Delegate {
  findUnique: (args: unknown) => Promise<unknown>;
  findFirst: (args: unknown) => Promise<unknown>;
}

const delegate = prisma.resume as unknown as Delegate;
const originalFindUnique = delegate.findUnique;
const originalFindFirst = delegate.findFirst;

afterEach(() => {
  delegate.findUnique = originalFindUnique;
  delegate.findFirst = originalFindFirst;
});

const mockOwnedResume = () => {
  delegate.findUnique = async () => ({ id: "resume-1", userId: "user-1" });
  delegate.findFirst = async () => ({ id: "resume-1", userId: "user-1" });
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

describe("ResumeService.scoreResumeCompleteness", () => {
  it("awards full marks when every standard section is present", async () => {
    mockOwnedResume();
    const text =
      "Ada ada@example.com Summary: engineer. Experience: built systems. " +
      "Education: B.Tech. Skills: TypeScript. Projects: portfolio.";

    const service = new ResumeService();
    const result = await service.scoreResumeCompleteness("user-1", "resume-1", text);

    assert.equal(result.score, 100);
    assert.equal(result.grade, "excellent");
    assert.deepEqual(result.absentSections, []);
    assert.match(result.message, /All expected resume sections/);
  });

  it("names the missing sections and grades a partial resume", async () => {
    mockOwnedResume();

    const service = new ResumeService();
    const result = await service.scoreResumeCompleteness(
      "user-1",
      "resume-1",
      "Experience: built systems. Skills: TypeScript.",
    );

    // experience (30) + skills (15) = 45 -> "needs work".
    assert.equal(result.score, 45);
    assert.equal(result.grade, "needs work");
    assert.deepEqual(result.presentSections, ["experience", "skills"]);
    assert.deepEqual(result.absentSections, ["contact", "summary", "education", "projects"]);
    assert.match(result.message, /Add these missing section\(s\)/);
  });

  it("does not count a malformed email as contact information", async () => {
    mockOwnedResume();

    const service = new ResumeService();
    const result = await service.scoreResumeCompleteness(
      "user-1",
      "resume-1",
      "Reach me at ada@examplecom. Experience: built systems. Skills: TypeScript.",
    );

    // The old unescaped dot matched "ada@examplecom" as an email address.
    assert.equal(result.presentSections.includes("contact"), false);
    assert.equal(result.absentSections.includes("contact"), true);
  });

  it("accepts a plain phone number without a leading plus as contact", async () => {
    mockOwnedResume();

    const service = new ResumeService();
    const result = await service.scoreResumeCompleteness(
      "user-1",
      "resume-1",
      "Call (555) 123-4567. Experience: built systems. Skills: TypeScript.",
    );

    assert.equal(result.presentSections.includes("contact"), true);
    // contact (20) + experience (30) + skills (15) = 65 -> needs work.
    assert.equal(result.score, 65);
    assert.equal(result.grade, "needs work");
  });
});

describe("ResumeService.analyzeBulletImpact", () => {
  it("classifies bullets by action verb and metric", async () => {
    mockOwnedResume();
    const text = [
      "- Built cache reducing latency by 45%",
      "- Improved onboarding",
      "- weekly meetings",
    ].join("\n");

    const service = new ResumeService();
    const result = await service.analyzeBulletImpact("user-1", "resume-1", text);

    assert.equal(result.totalBullets, 3);
    assert.equal(result.strongBullets, 1);
    assert.equal(result.impactPercent, 33);
    assert.equal(result.weakest.length, 1);
    assert.equal(result.weakest[0].text, "weekly meetings");
    assert.match(result.message, /Only 33% of bullets/);
  });

  it("praises a strong bullet set", async () => {
    mockOwnedResume();
    const text = "- Led migration cutting costs 30%\n- Shipped feature used by 2000 users";

    const service = new ResumeService();
    const result = await service.analyzeBulletImpact("user-1", "resume-1", text);

    assert.equal(result.totalBullets, 2);
    assert.equal(result.strongBullets, 2);
    assert.equal(result.impactPercent, 100);
    assert.match(result.message, /100% of bullets are strong/);
  });

  it("flags bullets that pair a verb and metric but run past 40 words", async () => {
    mockOwnedResume();
    const longBullet =
      "- Built a 30% faster pipeline " + Array.from({ length: 40 }, (_, i) => `detail${i}`).join(" ");

    const service = new ResumeService();
    const result = await service.analyzeBulletImpact("user-1", "resume-1", longBullet);

    assert.equal(result.totalBullets, 1);
    assert.equal(result.strongBullets, 0);
    assert.equal(result.impactPercent, 0);
    assert.equal(result.weakest.length, 0);
  });

  it("ignores empty bullet markers instead of scoring them as weak bullets", async () => {
    mockOwnedResume();

    const service = new ResumeService();
    const result = await service.analyzeBulletImpact(
      "user-1",
      "resume-1",
      "- Built 5 services\n-\n•   \n* Reduced costs by 20%",
    );

    assert.equal(result.totalBullets, 2);
    assert.equal(result.strongBullets, 2);
    assert.equal(result.impactPercent, 100);
    assert.deepEqual(result.weakest, []);

    await expectApiError(
      () => service.analyzeBulletImpact("user-1", "resume-1", "-\n•  "),
      400,
    );
  });

  it("rejects text without bullets", async () => {
    mockOwnedResume();
    const service = new ResumeService();
    await expectApiError(
      () => service.analyzeBulletImpact("user-1", "resume-1", "Plain paragraph without bullets."),
      400,
    );
  });
});

describe("ResumeService.analyzeSectionBalance", () => {
  it("reports balanced and lopsided sections", async () => {
    mockOwnedResume();
    const text = [
      "Summary",
      "Senior engineer delivering platform work",
      "Experience",
      "Built and shipped services improving latency across teams",
      "Education",
      "B.Tech in computer science",
      "Skills",
      "TypeScript SQL Docker",
    ].join("\n");

    const service = new ResumeService();
    const result = await service.analyzeSectionBalance("user-1", "resume-1", text);

    assert.equal(result.balanced, false);
    const byName = new Map(result.sections.map((s) => [s.name, s]));
    // 5 of 24 words: 20.8% of the document, above the 5-12% summary band.
    assert.equal(byName.get("summary")?.status, "overweight");
    assert.equal(byName.get("summary")?.sharePercent, 20.8);
    // 8 of 25 words: 32%, below the 45-65% experience band.
    assert.equal(byName.get("experience")?.status, "underweight");
    assert.equal(byName.get("education")?.status, "balanced");
    assert.equal(byName.get("skills")?.status, "balanced");
    assert.match(result.message, /Fix 2 lopsided section\(s\)/);
  });

  it("reports a missing section when a header is absent", async () => {
    mockOwnedResume();
    const text = ["Experience", "Built and shipped services across teams", "Skills", "TypeScript SQL"].join("\n");

    const service = new ResumeService();
    const result = await service.analyzeSectionBalance("user-1", "resume-1", text);

    const summary = result.sections.find((s) => s.name === "summary");
    assert.equal(summary?.status, "missing");
    assert.equal(summary?.words, 0);
  });
});

describe("ResumeService.analyzeKeywordGap", () => {
  it("splits keywords into covered and missing with a coverage percentage", async () => {
    mockOwnedResume();

    const service = new ResumeService();
    const result = await service.analyzeKeywordGap(
      "user-1",
      "resume-1",
      "Built TypeScript services with Docker for teams.",
      ["TypeScript", "SQL", "Docker", "Kubernetes"],
    );

    assert.equal(result.keywordsChecked, 4);
    assert.equal(result.coveragePercent, 50);
    assert.deepEqual(
      result.covered,
      [
        { keyword: "TypeScript", occurrences: 1 },
        { keyword: "Docker", occurrences: 1 },
      ],
    );
    assert.deepEqual(result.missing, ["SQL", "Kubernetes"]);
    assert.match(result.advice, /2 missing keyword\(s\)/);
  });

  it("skips blank entries and praises strong coverage", async () => {
    mockOwnedResume();

    const service = new ResumeService();
    const result = await service.analyzeKeywordGap(
      "user-1",
      "resume-1",
      "TypeScript and Docker and SQL experience.",
      ["TypeScript", "  ", "", "Docker", "SQL"],
    );

    // Blank keywords are ignored: 3 checked, 3 covered.
    assert.equal(result.keywordsChecked, 3);
    assert.equal(result.coveragePercent, 100);
    assert.deepEqual(result.missing, []);
    assert.match(result.advice, /Strong keyword alignment/);
  });

  it("rejects a non-array keyword list", async () => {
    mockOwnedResume();
    const service = new ResumeService();
    await expectApiError(
      () =>
        service.analyzeKeywordGap(
          "user-1",
          "resume-1",
          "Some resume text",
          "docker" as unknown as string[],
        ),
      400,
    );
  });
});

describe("ResumeService.getKeywordDensityHeatmap", () => {
  const buildHeatmapText = () => {
    const words: string[] = [];
    // 379 filler words, 16 docker (4%), 4 kubernetes (1%), 1 fastapi (0.25%).
    for (let i = 0; i < 379; i++) words.push("filler");
    for (let i = 0; i < 16; i++) words.push("docker");
    for (let i = 0; i < 4; i++) words.push("kubernetes");
    words.push("fastapi");
    return words.join(" ");
  };

  it("bands terms into overused, healthy and thin densities", async () => {
    mockOwnedResume();

    const service = new ResumeService();
    const result = await service.getKeywordDensityHeatmap(
      "user-1",
      "resume-1",
      buildHeatmapText(),
    );

    assert.equal(result.totalWords, 400);
    const byTerm = new Map(result.cells.map((cell) => [cell.term, cell]));
    assert.equal(byTerm.get("docker")?.band, "overused");
    assert.equal(byTerm.get("docker")?.densityPercent, 4);
    assert.equal(byTerm.get("kubernetes")?.band, "healthy");
    assert.equal(byTerm.get("fastapi")?.band, "thin");
    assert.ok(result.overusedTerms.includes("docker"));
    assert.deepEqual(result.balancedTopTerms, ["kubernetes"]);
    assert.match(result.message, /repeated 3%\+ of the document/);
  });

  it("replays a natural spread message when nothing is overused", async () => {
    mockOwnedResume();
    // 200 words, each unique term appears once: 0.5% each -> all healthy.
    const terms = Array.from({ length: 200 }, (_, i) => `term${i}`.padEnd(8, "x")).join(" ");

    const service = new ResumeService();
    const result = await service.getKeywordDensityHeatmap("user-1", "resume-1", terms);

    assert.deepEqual(result.overusedTerms, []);
    assert.match(result.message, /Keyword spread looks natural/);
  });
});

describe("ResumeService.runAtsFormatChecklist", () => {
  it("passes a well-formed resume as ats-safe", async () => {
    mockOwnedResume();
    const text =
      "Ada Lovelace\nada@example.com | +1 555 123 4567\nExperience: Built APIs from 2021-2024\n" +
      "Education: B.Tech Computer Science\nSkills: TypeScript SQL Docker";

    const service = new ResumeService();
    const result = await service.runAtsFormatChecklist("user-1", "resume-1", text);

    assert.equal(result.passed, 6);
    assert.equal(result.total, 6);
    assert.equal(result.score, 100);
    assert.equal(result.verdict, "ats-safe");
    assert.deepEqual(result.fixes, []);
  });

  it("fails a decorative, structure-free document as ats-likely-broken", async () => {
    mockOwnedResume();

    const service = new ResumeService();
    const result = await service.runAtsFormatChecklist(
      "user-1",
      "resume-1",
      "★ Profile ➜ creative person",
    );

    // Only the scannable-length check passes: round(1/6*100) = 17.
    assert.equal(result.passed, 1);
    assert.equal(result.score, 17);
    assert.equal(result.verdict, "ats-likely-broken");
    assert.equal(result.fixes.length, 5);
    const failedNames = result.checks.filter((c) => !c.passed).map((c) => c.name);
    assert.ok(failedNames.includes("No decorative glyphs"));
    assert.ok(failedNames.includes("Standard section headings"));
    assert.match(result.message, /5 of 6 checks failed/);
  });

  it("grades a single failed check as ats-risky", async () => {
    mockOwnedResume();
    const text =
      "Ada Lovelace ★\nada@example.com | +1 555 123 4567\nExperience: Built APIs from 2021-2024\n" +
      "Education: B.Tech Computer Science\nSkills: TypeScript SQL Docker";

    const service = new ResumeService();
    const result = await service.runAtsFormatChecklist("user-1", "resume-1", text);

    // Only the decorative-glyph check fails: round(5/6*100) = 83.
    assert.equal(result.passed, 5);
    assert.equal(result.score, 83);
    assert.equal(result.verdict, "ats-risky");
    assert.match(result.message, /1 of 6 checks failed/);
  });

  it("rejects empty text", async () => {
    mockOwnedResume();
    const service = new ResumeService();
    await expectApiError(
      () => service.runAtsFormatChecklist("user-1", "resume-1", "   "),
      400,
    );
  });
});