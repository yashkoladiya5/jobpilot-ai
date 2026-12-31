import { AnalysisStatus } from "@prisma/client";
import prisma from "../../config/prisma";
import { ApiError } from "../../utils/ApiError";
import { generateStructuredResponse, toRawResponseJson } from "./gemini.client";
import { coverLetterSchema } from "./schemas/cover-letter.schema";
import { buildCoverLetterPrompt } from "./prompts/cover-letter.prompt";
import { readTextFileSafely } from "../../utils/fs";
import { requireOwnedResume } from "../../utils/resume";
import { jobExistsForUser } from "../../utils/job";
import { countWords, splitSentences } from "../../utils/text";
import { SUPPORTED_COVER_LETTER_TONES } from "../../constants";

/**
 * Service for generating AI-powered cover letters using user resumes and job descriptions.
 */
export class CoverLetterService {
  /** Normalizes a requested tone to trimmed lowercase and rejects unsupported values. */
  private assertSupportedTone(tone: unknown): string {
    // Widen to readonly string[] so .includes accepts any runtime string;
    // the constant itself stays a literal tuple for z.enum.
    const supported: readonly string[] = SUPPORTED_COVER_LETTER_TONES;
    if (typeof tone !== "string") {
      throw ApiError.badRequest(`Unsupported tone. Supported tones: ${supported.join(', ')}`);
    }
    // Trim as well as lowercase: the route schemas already normalize, but
    // internal callers (and future routes) must get the same contract.
    const normalized = tone.trim().toLowerCase();
    if (!supported.includes(normalized)) {
      throw ApiError.badRequest(`Unsupported tone. Supported tones: ${supported.join(', ')}`);
    }
    return normalized;
  }

  async generateCoverLetter(
    userId: string,
    resumeId: string,
    jobDescription: string,
    jobId?: string,
    tone?: string
  ) {
    const trimmedDescription =
      typeof jobDescription === "string" ? jobDescription.trim() : "";
    if (trimmedDescription.length === 0) {
      throw ApiError.badRequest('A job description is required to generate a cover letter.');
    }

    const resume = await requireOwnedResume(userId, resumeId);

    const resumeText = await readTextFileSafely(
      resume.filePath,
      `[Binary file: ${resume.fileName} (${resume.mimeType}) - text extraction not yet supported for this format]`,
    );

    // Only store a jobId that belongs to this user. A stale or foreign id
    // would otherwise fail the foreign-key check (or silently link another
    // user's row on databases without one).
    const cleanJobId = typeof jobId === "string" ? jobId.trim() : "";
    const linkedJobId =
      cleanJobId && (await jobExistsForUser(userId, cleanJobId))
        ? cleanJobId
        : null;

    // Validate the tone here too, not only at the route layer: this service
    // is the single gate before the tone reaches the prompt and the database,
    // so a future caller cannot bypass the validator and inject arbitrary
    // text into the prompt.
    const selectedTone =
      tone === undefined ||
      tone === null ||
      (typeof tone === "string" && tone.trim().length === 0)
        ? "professional"
        : this.assertSupportedTone(tone);

    const coverLetterRecord = await prisma.coverLetter.create({
      data: {
        userId,
        resumeId,
        jobId: linkedJobId,
        jobDescription: trimmedDescription,
        tone: selectedTone,
        coverLetterText: "",
        status: AnalysisStatus.PROCESSING,
      },
    });

    const prompt = buildCoverLetterPrompt(resumeText, trimmedDescription, selectedTone);
    const result = await generateStructuredResponse(prompt, coverLetterSchema).catch(
      async (error: unknown) => {
        const errorMessage =
          error instanceof Error && error.message
            ? error.message
            : "Cover letter generation failed";
        try {
          await prisma.coverLetter.update({
            where: { id: coverLetterRecord.id },
            data: {
              status: AnalysisStatus.FAILED,
              errorMessage,
            },
          });
        } catch {
          // Preserve the original generation error if the failure update fails.
        }
        throw error;
      },
    );

    return prisma.coverLetter.update({
      where: { id: coverLetterRecord.id },
      data: result.success && result.data
        ? {
            status: AnalysisStatus.COMPLETED,
            coverLetterText: result.data.coverLetter,
            tone: result.data.tone,
            rawResponse: toRawResponseJson(result.rawResponse),
            generatedAt: new Date(),
          }
        : {
            status: AnalysisStatus.FAILED,
            errorMessage: result.error || "Cover letter generation failed",
            rawResponse: toRawResponseJson(result.rawResponse),
          },
    });
  }

  async getCoverLetter(id: string, userId: string) {
    const coverLetter = await prisma.coverLetter.findFirst({
      where: { id, userId },
    });

    if (!coverLetter) {
      throw ApiError.notFound("Cover letter not found");
    }

    return coverLetter;
  }

  async getUserCoverLetters(
    userId: string,
    options?: { tone?: string; limit?: number }
  ) {
    // Optional tone filter: an unsupported tone is a precise 400 here as
    // well as at the route layer, so callers that bypass the router (tests,
    // future internal callers) still get the same contract.
    const where: { userId: string; tone?: string } = { userId };
    if (options?.tone) {
      where.tone = this.assertSupportedTone(options.tone);
    }

    // Clamp the requested page size into the same 1..100 range the route
    // schema enforces: a zero, negative, fractional, or huge value from an
    // internal caller must not reverse the scan or load unbounded rows.
    const requestedLimit = options?.limit;
    const take =
      typeof requestedLimit === "number" && Number.isFinite(requestedLimit)
        ? Math.min(100, Math.max(1, Math.trunc(requestedLimit)))
        : 100;

    return prisma.coverLetter.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take,
      include: {
        resume: {
          select: { id: true, fileName: true },
        },
      },
    });
  }

  async updateCoverLetter(userId: string, id: string, coverLetterText: string, tone?: string) {
    const coverLetter = await this.getCoverLetter(id, userId);

    if (coverLetter.status !== AnalysisStatus.COMPLETED) {
      throw ApiError.badRequest("Cannot update a cover letter that has not finished generating");
    }

    const normalizedTone = tone ? this.assertSupportedTone(tone) : undefined;

    return prisma.coverLetter.update({
      where: { id },
      data: {
        coverLetterText,
        ...(normalizedTone ? { tone: normalizedTone } : {}),
      },
    });
  }

  async deleteCoverLetter(id: string, userId: string) {
    const deleted = await prisma.coverLetter.deleteMany({
      where: { id, userId },
    });

    if (deleted.count === 0) {
      throw ApiError.notFound("Cover letter not found");
    }

    return { deletedId: id };
  }

  async adjustCoverLetterTone(userId: string, id: string, newTone: string) {
    const coverLetter = await this.getCoverLetter(id, userId);

    if (coverLetter.status !== AnalysisStatus.COMPLETED) {
      throw ApiError.badRequest("Cannot adjust tone of an incomplete cover letter");
    }

    const requestedTone = this.assertSupportedTone(newTone);

    // Since we are mocking AI here without making an actual LLM call for simplicity:
    // In a real application, we'd call Gemini again with the new tone.
    let adjustedText = coverLetter.coverLetterText;

    // Mock adjustments
    if (requestedTone === "enthusiastic") {
      adjustedText = adjustedText.replace("I am writing to express my interest", "I am absolutely thrilled to apply");
      adjustedText = adjustedText.replace("Sincerely,", "With immense excitement,\n");
    } else if (requestedTone === "confident") {
      adjustedText = adjustedText.replace("I am writing to express my interest", "I am writing to demonstrate how my skills make me the ideal candidate");
      adjustedText = adjustedText.replace("I believe my skills", "I am confident my skills");
    }

    return prisma.coverLetter.update({
      where: { id },
      data: {
        coverLetterText: adjustedText,
        tone: requestedTone,
        updatedAt: new Date()
      },
    });
  }

  async scoreLetterSpecificity(userId: string, id: string) {
    const coverLetter = await this.getCoverLetter(id, userId);

    const text = coverLetter.coverLetterText ?? "";
    const jobWords = coverLetter.jobDescription
      ? new Set(coverLetter.jobDescription.toLowerCase().split(/\s+/).filter((w) => w.length > 5))
      : new Set<string>();

    // Quantified achievements: numbers that are not bare years at sentence starts.
    // The % unit needs no trailing \b: % is a non-word character, so a \b
    // after it can never match and "35%" would slip through uncounted.
    const metricMatches = text.match(/\b\d+(?:\.\d+)?\s?(?:%|percent|x\b|k\b|m\b|bn\b|users\b|clients\b|projects\b|hours\b|days\b|weeks\b|months\b|years\b|records\b)/gi) ?? [];

    // Generic filler phrases that make letters templated.
    const fillerPhrases = [
      "team player",
      "hard-working",
      "hard working",
      "excellent communication skills",
      "strong work ethic",
      "dynamic environment",
      "fast-paced environment",
      "proven track record",
      "detail-oriented",
      "results-driven",
    ];
    const lower = text.toLowerCase();
    const fillersFound = fillerPhrases.filter((p) => lower.includes(p));

    // Role/title presence: does the letter name the job from the description header?
    const roleMentioned = lower.includes("position of") || lower.includes("role of");

    const words = countWords(text);
    const uniqueSignal = metricMatches.length * 15 + (roleMentioned ? 10 : 0) + (jobWords.size > 0 ? Math.min(jobWords.size, 20) : 0);
    const penalty = fillersFound.length * 12;
    const score = Math.max(0, Math.min(100, 40 + uniqueSignal - penalty + (words > 150 ? 5 : 0)));

    return {
      coverLetterId: coverLetter.id,
      wordCount: words,
      quantifiedAchievements: metricMatches.length,
      genericPhrasesFound: fillersFound,
      namesSpecificRole: roleMentioned,
      score,
      grade: score >= 75 ? "personalized" : score >= 50 ? "mix of specifics and filler" : "reads like a template",
      message: fillersFound.length > 0
        ? `Replace ${fillersFound.length} generic phrase(s) with quantified wins to raise specificity.`
        : score >= 75
          ? "Strong, specific letter — it references concrete results."
          : "Add at least one metric or named outcome to stand out.",
      scoredAt: new Date().toISOString()
    };
  }

  async checkCallToAction(userId: string, id: string) {
    const coverLetter = await this.getCoverLetter(id, userId);
    const text = coverLetter.coverLetterText ?? "";

    const sentences = splitSentences(text);

    const closing = sentences.slice(-3).join(" ").toLowerCase();

    const ctaSignals = [
      "look forward",
      "follow up",
      "schedule",
      "discuss",
      "interview",
      "available for",
      "contact me",
      "reach out",
      "call",
    ];
    const foundSignals = ctaSignals.filter((signal) => {
      const escaped = signal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return new RegExp(`\\b${escaped}\\b`).test(closing);
    });

    const hasAvailability = /\d{3}[-.)]\s?\d{3}[-.]\d{4}|[\w.+-]+@[\w-]+\.[\w.-]+/.test(text);
    const confidentClosing = /(sincerely|best regards|thank you)/i.test(closing);

    const grade =
      foundSignals.length >= 2 && hasAvailability
        ? "strong"
        : foundSignals.length >= 1
          ? "partial"
          : "missing";

    return {
      coverLetterId: coverLetter.id,
      grade,
      ctaSignalsFound: foundSignals,
      hasContactDetails: hasAvailability,
      courteousClosing: confidentClosing,
      advice: grade === "strong"
        ? "Closing clearly invites the next step and gives a way to reach you."
        : grade === "partial"
          ? foundSignals.length >= 2
            ? "Add a phone number or email address so the recruiter can reach you."
            : "Add one explicit next step, e.g. 'I will follow up next week to schedule a conversation.'"
          : "Your letter never asks for anything — end with a concrete next step and your contact details.",
      checkedAt: new Date().toISOString()
    };
  }

  async checkLengthConstraints(userId: string, id: string) {
    const coverLetter = await this.getCoverLetter(id, userId);
    const text = coverLetter.coverLetterText ?? "";

    const MIN_WORDS = 250;
    const MAX_WORDS = 400;
    const MIN_PARAGRAPHS = 3;
    const MAX_PARAGRAPHS = 5;
    const LONG_SENTENCE_WORDS = 30;

    const words = countWords(text);
    const paragraphs = text
      .split(/\n\s*\n/)
      .map((p) => p.trim())
      .filter(Boolean);
    const sentences = splitSentences(text);
    const longSentences = sentences
      .map((sentence, index) => ({ index: index + 1, words: countWords(sentence) }))
      .filter((sentence) => sentence.words > LONG_SENTENCE_WORDS);

    const verdict =
      words < MIN_WORDS ? "too_short" : words > MAX_WORDS ? "too_long" : "within_range";

    const issues: string[] = [];
    if (words < MIN_WORDS) issues.push(`Add ${MIN_WORDS - words} more words to reach the ${MIN_WORDS}-word floor.`);
    if (words > MAX_WORDS) issues.push(`Trim ${words - MAX_WORDS} words — recruiters skim past ${MAX_WORDS}.`);
    if (paragraphs.length < MIN_PARAGRAPHS) issues.push("Use at least 3 paragraphs: hook, evidence, closing.");
    if (paragraphs.length > MAX_PARAGRAPHS) issues.push(`Merge paragraphs down to ${MAX_PARAGRAPHS} or fewer.`);
    if (longSentences.length > 0) issues.push(`Sentence(s) ${longSentences.map((s) => s.index).join(", ")} exceed ${LONG_SENTENCE_WORDS} words — split them.`);

    return {
      coverLetterId: coverLetter.id,
      wordCount: words,
      targetRange: { min: MIN_WORDS, max: MAX_WORDS },
      verdict,
      paragraphCount: paragraphs.length,
      sentenceCount: sentences.length,
      longSentences,
      issues,
      message: issues.length === 0
        ? `Well sized: ${words} words in ${paragraphs.length} paragraphs.`
        : issues.join(" "),
      checkedAt: new Date().toISOString()
    };
  }

  async scoreOpeningHook(userId: string, id: string) {
    const coverLetter = await this.getCoverLetter(id, userId);
    const text = coverLetter.coverLetterText ?? "";

    const sentences = splitSentences(text);
    const opener = sentences.slice(0, 2).join(" ");
    const openerLower = opener.toLowerCase();

    const cliches = [
      "i am writing to apply",
      "i am writing to express",
      "to whom it may concern",
      "i hope this message finds you well",
      "i saw your job posting",
      "with great interest",
    ];
    const clichesFound = cliches.filter((c) => openerLower.includes(c));

    let score = 50;
    if (clichesFound.length > 0) score -= 15 * clichesFound.length;
    if (/(\d+(?:\.\d+)?\s*%|\$\s?\d|\b\d{2,}\b)/.test(opener)) score += 20;
    if (/\b(i|my)\b/i.test(opener) && /\b(built|shipped|led|grew|reduced|increased|launched)\b/i.test(opener)) score += 15;
    if (/(your company|your team|@[a-z0-9.-]+)/i.test(opener) === false && /\b[a-z]{3,}\b/.test(openerLower)) score += 5;
    if (countWords(opener) > 45) score -= 10;
    score = Math.max(0, Math.min(100, score));

    const grade = score >= 70 ? "strong" : score >= 45 ? "workable" : "weak";

    return {
      coverLetterId: coverLetter.id,
      openingLines: opener,
      score,
      grade,
      clichesFound,
      advice: grade === "strong"
        ? "Hook leads with proof, not pleasantries — keep it."
        : clichesFound.length > 0
          ? `Drop "${clichesFound[0]}" and open with the single most relevant win instead.`
          : "Open with a concrete result tied to the role; save introductions for paragraph two.",
      scoredAt: new Date().toISOString()
    };
  }

  async getCoverLetterStatistics(userId: string) {
    // Bounded scan: statistics aggregate the user's letter history, but an
    // unbounded findMany would load every letter a power user ever generated.
    const letters = await prisma.coverLetter.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 500,
    });

    const totalCount = letters.length;
    const toneDistribution: Record<string, number> = {};
    let totalWordCount = 0;

    for (const letter of letters) {
      const tone = letter.tone || "professional";
      toneDistribution[tone] = (toneDistribution[tone] || 0) + 1;
      if (letter.coverLetterText) {
        totalWordCount += countWords(letter.coverLetterText);
      }
    }

    const averageWordCount = totalCount > 0 ? Math.round(totalWordCount / totalCount) : 0;

    return {
      totalGenerated: totalCount,
      averageWordCount,
      toneDistribution,
      mostUsedTone: Object.entries(toneDistribution).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "professional",
      summary: totalCount === 0
        ? "No cover letters generated yet."
        : `Generated ${totalCount} tailored cover letters with an average length of ${averageWordCount} words.`
    };
  }

  async auditReadinessScore(userId: string, id: string) {
    const letter = await this.getCoverLetter(id, userId);
    const words = countWords(letter.coverLetterText || "");
    const hasJobId = !!letter.jobId;
    const isCompleted = letter.status === AnalysisStatus.COMPLETED;

    let score = 50;
    if (words >= 200 && words <= 450) score += 25;
    else if (words > 100 && words < 200) score += 10;

    if (hasJobId) score += 15;
    if (isCompleted) score += 10;

    return {
      coverLetterId: letter.id,
      readinessScore: Math.min(score, 100),
      wordCount: words,
      isLinkedToJob: hasJobId,
      status: letter.status,
      verdict: score >= 80 ? "Ready to Send" : "Needs Review",
    };
  }
}
