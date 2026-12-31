import { AnalysisStatus } from "@prisma/client";
import prisma from "../../config/prisma";
import { generateStructuredResponse, toRawResponseJson } from "./gemini.client";
import { buildResumeMatchingPrompt } from "./prompts/resume-matching.prompt";
import { resumeMatchingSchema, ResumeMatchingOutput } from "./schemas/resume-matching.schema";
import { ApiError } from "../../utils/ApiError";
import { requireOwnedResume } from "../../utils/resume";
import { readTextFileOrThrow } from "../../utils/fs";

/**
 * Clamps a client-supplied page size into [1, 50] so an unvalidated query
 * param cannot force an oversized scan. Shared by every list endpoint in
 * this service so the bounds cannot drift apart.
 */
const clampMatchLimit = (limit: number): number =>
  Math.min(Math.max(1, Math.floor(limit) || 5), 50);

/**
 * Service that uses AI to score and match user resumes against specific job descriptions.
 */
export class MatchingService {
  async matchResumeAndJob(
    userId: string,
    resumeId: string,
    jobDescription: string
  ): Promise<{ matchResult: ResumeMatchingOutput; analysisId: string }> {
    const trimmedDescription = jobDescription?.trim() ?? "";
    if (trimmedDescription.length === 0) {
      throw ApiError.badRequest("A job description is required for matching.");
    }
    if (trimmedDescription.length > 60_000) {
      throw ApiError.badRequest("Job description is too long. Please limit it to 60,000 characters.");
    }

    const resume = await requireOwnedResume(userId, resumeId);

    const resumeText = await readTextFileOrThrow(
      resume.filePath,
      "Could not read resume file. Only text-based resumes are supported.",
    );

    const analysis = await prisma.jobAnalysis.create({
      data: {
        userId,
        jobDescription: trimmedDescription,
        status: AnalysisStatus.PROCESSING,
      },
    });

    const prompt = buildResumeMatchingPrompt(resumeText, trimmedDescription);
    const response = await generateStructuredResponse(prompt, resumeMatchingSchema);

    if (!response.success || !response.data) {
      await prisma.jobAnalysis.update({
        where: { id: analysis.id },
        data: { status: AnalysisStatus.FAILED, errorMessage: response.error || "Analysis failed" },
      });
      throw ApiError.internal(response.error || "Failed to analyze match");
    }

    await prisma.jobAnalysis.update({
      where: { id: analysis.id },
      data: {
        status: AnalysisStatus.COMPLETED,
        resumeMatchScore: response.data.matchScore,
        missingSkills: response.data.missingSkills,
        recommendedChanges: response.data.priorityImprovements,
        rawResponse: toRawResponseJson(response.rawResponse),
        analyzedAt: new Date(),
      },
    });

    return { matchResult: response.data, analysisId: analysis.id };
  }

  async getMatchResult(analysisId: string, userId: string) {
    const analysis = await prisma.jobAnalysis.findFirst({
      where: { id: analysisId, userId },
    });
    if (!analysis) throw ApiError.notFound("Match analysis not found");
    return analysis;
  }

  async getTopMatchesForResume(resumeId: string, userId: string, limit: number = 5) {
    await requireOwnedResume(userId, resumeId);

    // Project only the fields the client renders.
    const safeLimit = clampMatchLimit(limit);

    return prisma.jobAnalysis.findMany({
      where: { userId, resumeMatchScore: { not: null } },
      orderBy: { resumeMatchScore: "desc" },
      take: safeLimit,
      select: {
        id: true,
        resumeMatchScore: true,
        missingSkills: true,
        analyzedAt: true,
        job: { select: { companyName: true, role: true } },
      },
    });
  }

  async getMatchDetails(analysisId: string, userId: string) {
    const analysis = await prisma.jobAnalysis.findFirst({
      where: { id: analysisId, userId },
      include: {
        job: true,
      }
    });

    if (!analysis) {
      throw ApiError.notFound("Match analysis not found");
    }

    if (analysis.resumeMatchScore === null) {
      throw ApiError.badRequest("This analysis does not have a match score computed yet.");
    }

    return {
      score: analysis.resumeMatchScore,
      missingSkills: analysis.missingSkills || [],
      recommendedChanges: analysis.recommendedChanges || [],
      jobRole: analysis.job?.role || "Unknown",
      company: analysis.job?.companyName || "Unknown",
      analyzedAt: analysis.analyzedAt,
    };
  }

  async getRecentMatches(userId: string, limit: number = 5) {
    // Shared clamp keeps the scan bound identical to getTopMatchesForResume.
    const safeLimit = clampMatchLimit(limit);

    const recentMatches = await prisma.jobAnalysis.findMany({
      where: {
        userId,
        resumeMatchScore: { not: null },
        status: AnalysisStatus.COMPLETED
      },
      orderBy: { analyzedAt: "desc" },
      take: safeLimit,
      select: {
        id: true,
        resumeMatchScore: true,
        recommendedChanges: true,
        analyzedAt: true,
        job: { select: { companyName: true, role: true, location: true } },
      }
    });

    return recentMatches.map(match => ({
      id: match.id,
      score: match.resumeMatchScore,
      jobRole: match.job?.role || "Unknown",
      company: match.job?.companyName || "Unknown",
      location: match.job?.location || "Unknown",
      analyzedAt: match.analyzedAt,
      priorityImprovementsCount: Array.isArray(match.recommendedChanges)
        ? match.recommendedChanges.length
        : 0
    }));
  }

  async predictWorkStyleFit(userId: string, resumeId: string, companyValuesText: string) {
    const resume = await requireOwnedResume(userId, resumeId);
    const cleanValues = typeof companyValuesText === "string"
      ? companyValuesText.trim()
      : "";
    if (cleanValues.length === 0) {
      throw ApiError.badRequest("companyValuesText is required for work-style fit.");
    }
    // The comparison is keyword-based, so bound the input instead of doing
    // work over an arbitrarily large string.
    const boundedValues = cleanValues.slice(0, 20000);

    // Reuse the ownership-checked resume instead of a second, unscoped fetch.
    // Cap prompt size for very large resumes to protect token budgets.
    const MAX_RESUME_CHARS = 60000;
    const resumeText = (await readTextFileOrThrow(
      resume.filePath,
      "Resume file could not be read."
    )).slice(0, MAX_RESUME_CHARS);

    const resumeLower = resumeText.toLowerCase();
    const valuesLower = boundedValues.toLowerCase();

    const dimensions: { name: string; signals: string[] }[] = [
      { name: "autonomy", signals: ["independent", "self-directed", "ownership", "solo", "自主"] },
      { name: "collaboration", signals: ["team", "collaborat", "cross-functional", "pair"] },
      { name: "mentorship", signals: ["mentor", "coach", "taught", "training", "onboarded"] },
      { name: "speed", signals: ["fast-paced", "agile", "ship", "deadline", "startup"] },
      { name: "depth", signals: ["research", "deep dive", "architect", "patent", "publication"] },
      { name: "remote-first", signals: ["remote", "distributed", "async", "timezone"] },
    ];

    const scores = dimensions.map((dim) => {
      const inResume = dim.signals.filter((s) => resumeLower.includes(s)).length;
      const inValues = dim.signals.filter((s) => valuesLower.includes(s)).length;
      // Fit: both sides mention the dimension; gap: only one side does.
      let verdict: "aligned" | "unknown" | "gap";
      if (inResume > 0 && inValues > 0) verdict = "aligned";
      else if (inResume === 0 && inValues > 0) verdict = "gap";
      else verdict = "unknown";
      return { dimension: dim.name, resumeSignals: inResume, valuesSignals: inValues, verdict };
    });

    const aligned = scores.filter((s) => s.verdict === "aligned").length;
    const gaps = scores.filter((s) => s.verdict === "gap");
    const fitPercent = Math.round((aligned / dimensions.length) * 100);

    return {
      resumeId,
      fitPercent,
      alignedDimensions: aligned,
      scores,
      message: gaps.length > 0
        ? `Company emphasizes ${gaps.map((g) => g.dimension).join(", ")} which your resume does not evidence yet.`
        : aligned > 0
          ? `Strong work-style overlap — ${aligned}/${dimensions.length} dimensions align.`
          : "No clear work-style signals were detected in the resume or company values yet.",
      predictedAt: new Date().toISOString()
    };
  }
}

export const matchingService = new MatchingService();
