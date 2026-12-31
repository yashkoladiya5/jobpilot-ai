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

const mockOwnedResume = () => {
  delegate.findUnique = async () => ({ id: "resume-1", userId: "user-1" });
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

const words = (count: number) =>
  Array.from({ length: count }, (_, i) => `w${i}`).join(" ");

describe("ResumeService.estimateATSScore", () => {
  it("scores a complete, well-linked resume as High", async () => {
    mockOwnedResume();
    const text = "Experience in engineering. Education B.Tech. Skills TypeScript. https://linkedin.com/in/ada ".repeat(10);

    const service = new ResumeService();
    const result = await service.estimateATSScore("user-1", "resume-1", text);

    assert.equal(result.atsScore, 100);
    assert.equal(result.rating, "High");
    assert.deepEqual(result.deductions, []);
  });

  it("deducts for missing sections, brevity and an unlinked portfolio", async () => {
    mockOwnedResume();

    const service = new ResumeService();
    const bare = await service.estimateATSScore("user-1", "resume-1", "Short resume only.");
    // 100 - 30 (three missing sections) - 20 (very brief) = 50 -> Low.
    assert.equal(bare.atsScore, 50);
    assert.equal(bare.rating, "Low");
    assert.equal(bare.deductions.length, 4);
    assert.ok(bare.suggestions.length >= 4);

    const unlinked = await service.estimateATSScore(
      "user-1",
      "resume-1",
      `Experience, education, skills. Portfolio at http://example.com ${"x".repeat(520)}`,
    );
    // The plain http link without a LinkedIn profile costs 5 points.
    assert.equal(unlinked.atsScore, 95);
    assert.ok(unlinked.deductions.some((d) => d.includes("LinkedIn")));
  });

  it("grades a resume missing all standard sections as Medium", async () => {
    mockOwnedResume();

    const service = new ResumeService();
    // 100 - 30 (three missing sections) = 70 -> Medium.
    const result = await service.estimateATSScore(
      "user-1",
      "resume-1",
      "alpha ".repeat(100),
    );

    assert.equal(result.atsScore, 70);
    assert.equal(result.rating, "Medium");
    assert.equal(result.deductions.length, 3);
  });

  it("recognizes LinkedIn links case-insensitively", async () => {
    mockOwnedResume();

    const service = new ResumeService();
    const result = await service.estimateATSScore(
      "user-1",
      "resume-1",
      `Experience education skills. https://LinkedIn.com/in/ada ${"x ".repeat(300)}`,
    );

    assert.equal(result.atsScore, 100);
    assert.equal(result.deductions.some((d) => d.includes("LinkedIn")), false);
  });

  it("rejects empty text", async () => {
    mockOwnedResume();
    const service = new ResumeService();
    await expectApiError(
      () => service.estimateATSScore("user-1", "resume-1", ""),
      400,
    );
  });
});

describe("ResumeService.calculateGrammarScore", () => {
  it("deducts for brevity and passive phrases", async () => {
    mockOwnedResume();

    const service = new ResumeService();
    const result = await service.calculateGrammarScore(
      "user-1",
      "resume-1",
      "Responsibilities included writing tests and coordinating releases with the team.",
    );

    // 100 - 20 (under 100 words) - 5 (passive phrase) = 75.
    assert.equal(result.grammarScore, 75);
    assert.equal(result.suggestions.length, 2);
    assert.ok(result.suggestions.some((s) => s.includes("responsibilities included")));
  });

  it("praises a long, active document", async () => {
    mockOwnedResume();

    const service = new ResumeService();
    const result = await service.calculateGrammarScore(
      "user-1",
      "resume-1",
      words(120),
    );

    assert.equal(result.grammarScore, 100);
    assert.deepEqual(result.suggestions, ["Grammar and structure look excellent."]);
  });

  it("rejects whitespace-only text", async () => {
    mockOwnedResume();
    const service = new ResumeService();
    await expectApiError(
      () => service.calculateGrammarScore("user-1", "resume-1", "   "),
      400,
    );
  });
});

describe("ResumeService.extractKeyEntities", () => {
  it("returns the full entity lists for a substantial document", async () => {
    mockOwnedResume();

    const service = new ResumeService();
    const result = await service.extractKeyEntities("user-1", "resume-1", "x".repeat(600));

    assert.equal(result.entities.tools.length, 4);
    assert.equal(result.entities.languages.length, 4);
    assert.equal(result.entities.softSkills.length, 4);
  });

  it("trims the tool and language lists for a short document", async () => {
    mockOwnedResume();

    const service = new ResumeService();
    const result = await service.extractKeyEntities("user-1", "resume-1", "short text");

    assert.equal(result.entities.tools.length, 3);
    assert.equal(result.entities.languages.length, 3);
  });

  it("rejects whitespace-only text", async () => {
    mockOwnedResume();
    const service = new ResumeService();
    await expectApiError(
      () => service.extractKeyEntities("user-1", "resume-1", " "),
      400,
    );
  });
});

describe("ResumeService.suggestActionVerbs", () => {
  it("maps weak verbs to stronger replacements", async () => {
    mockOwnedResume();

    const service = new ResumeService();
    const result = await service.suggestActionVerbs(
      "user-1",
      "resume-1",
      "Helped the team, worked on features and was responsible for reporting.",
    );

    assert.equal(result.findingsCount, 3);
    const byVerb = new Map(result.replacements.map((r) => [r.weakVerb, r.suggestedReplacements]));
    assert.deepEqual(byVerb.get("helped"), ["Facilitated", "Collaborated", "Supported", "Guided"]);
    assert.deepEqual(byVerb.get("worked"), ["Executed", "Operated", "Spearheaded", "Directed"]);
    assert.deepEqual(byVerb.get("responsible for"), ["Managed", "Orchestrated", "Oversaw", "Led"]);
    assert.match(result.message, /Found 3 weak verbs/);
  });

  it("praises text without weak verbs", async () => {
    mockOwnedResume();

    const service = new ResumeService();
    const result = await service.suggestActionVerbs(
      "user-1",
      "resume-1",
      "Spearheaded migrations and launched reliable services.",
    );

    assert.equal(result.findingsCount, 0);
    assert.deepEqual(result.replacements, []);
    assert.match(result.message, /Great job!/);
  });

  it("maps the did, made and assisted verb groups", async () => {
    mockOwnedResume();

    const service = new ResumeService();
    const result = await service.suggestActionVerbs(
      "user-1",
      "resume-1",
      "Did reports, made dashboards and assisted customers.",
    );

    assert.equal(result.findingsCount, 3);
    const byVerb = new Map(result.replacements.map((r) => [r.weakVerb, r.suggestedReplacements]));
    assert.deepEqual(byVerb.get("did"), ["Executed", "Operated", "Spearheaded", "Directed"]);
    assert.deepEqual(byVerb.get("made"), ["Developed", "Engineered", "Constructed", "Formulated"]);
    assert.deepEqual(byVerb.get("assisted"), ["Facilitated", "Collaborated", "Supported", "Guided"]);
  });

  it("does not flag weak verbs hidden inside longer words", async () => {
    mockOwnedResume();

    const service = new ResumeService();
    const result = await service.suggestActionVerbs(
      "user-1",
      "resume-1",
      "Candidate networked with stakeholders and madeleine recipes.",
    );

    // "candidate", "networked" and "madeleine" contain did/worked/made as
    // substrings but are not weak verbs.
    assert.equal(result.findingsCount, 0);
    assert.deepEqual(result.replacements, []);
    assert.match(result.message, /Great job!/);
  });

  it("rejects whitespace-only text", async () => {
    mockOwnedResume();
    const service = new ResumeService();
    await expectApiError(
      () => service.suggestActionVerbs("user-1", "resume-1", "   "),
      400,
    );
  });
});

describe("ResumeService.suggestSummaryStatement and generateObjectiveStatement", () => {
  it("picks technical drafts for engineer or developer resumes", async () => {
    mockOwnedResume();

    const service = new ResumeService();
    const technical = await service.suggestSummaryStatement(
      "user-1",
      "resume-1",
      "Software Engineer with backend experience.",
    );
    assert.equal(technical.drafts.length, 2);
    assert.ok(technical.drafts.every((d) => d.includes("Engineer") || d.includes("Developer")));

    const general = await service.suggestSummaryStatement(
      "user-1",
      "resume-1",
      "Operations coordinator with logistics experience.",
    );
    assert.ok(general.drafts.every((d) => d.includes("Professional") || d.includes("Specialist")));
  });

  it("interpolates the target role into every objective statement", async () => {
    mockOwnedResume();

    const service = new ResumeService();
    const result = await service.generateObjectiveStatement(
      "user-1",
      "resume-1",
      "Data Analyst",
    );

    assert.equal(result.targetRole, "Data Analyst");
    assert.equal(result.statements.length, 3);
    assert.ok(result.statements.every((s) => s.includes("Data Analyst")));
    assert.match(result.message, /role of Data Analyst/);
  });

  it("rejects blank text and blank target roles", async () => {
    mockOwnedResume();
    const service = new ResumeService();
    await expectApiError(
      () => service.suggestSummaryStatement("user-1", "resume-1", "   "),
      400,
    );
    await expectApiError(
      () => service.generateObjectiveStatement("user-1", "resume-1", "   "),
      400,
    );
  });
});

describe("ResumeService.estimateReadTime", () => {
  it("rounds up to whole minutes at 225 words per minute", async () => {
    mockOwnedResume();

    const service = new ResumeService();
    const exact = await service.estimateReadTime("user-1", "resume-1", words(225));
    assert.equal(exact.wordCount, 225);
    assert.equal(exact.estimatedMinutes, 1);
    assert.equal(exact.estimatedSeconds, 60);
    assert.match(exact.message, /approx 1 minute/);

    // 226 words crosses into the second minute.
    const over = await service.estimateReadTime("user-1", "resume-1", words(226));
    assert.equal(over.estimatedMinutes, 2);
    assert.equal(over.estimatedSeconds, 61);
  });

  it("rejects whitespace-only text instead of counting it as one word", async () => {
    mockOwnedResume();
    const service = new ResumeService();
    await expectApiError(
      () => service.estimateReadTime("user-1", "resume-1", "   "),
      400,
    );
  });
});