import { AnalysisStatus } from "@prisma/client";
import prisma from "../../config/prisma";
import { ApiError } from "../../utils/ApiError";
import { stringList } from "../../utils/collections";
import { clampNumber } from "../../utils/math";
import { generateStructuredResponse, toRawResponseJson } from "./gemini.client";
import { resumeAnalysisSchema } from "./schemas/resume-analysis.schema";
import { buildResumeAnalysisPrompt } from "./prompts/resume-analysis.prompt";
import { readTextFileSafely } from "../../utils/fs";
import { requireOwnedResume } from "../../utils/resume";

export class ResumeAnalysisService {
  async analyzeResume(userId: string, resumeId: string) {
    const resume = await requireOwnedResume(userId, resumeId);

    const resumeText = await readTextFileSafely(
      resume.filePath,
      `[Binary file: ${resume.fileName} (${resume.mimeType}) - text extraction not yet supported for this format]`,
    );

    const analysis = await prisma.resumeAnalysis.create({
      data: {
        resumeId,
        userId,
        status: AnalysisStatus.PROCESSING,
      },
    });

    const prompt = buildResumeAnalysisPrompt(resumeText);
    const result = await generateStructuredResponse(prompt, resumeAnalysisSchema);

    return prisma.resumeAnalysis.update({
      where: { id: analysis.id },
      data: result.success && result.data
        ? {
            status: AnalysisStatus.COMPLETED,
            atsScore: result.data.atsScore,
            strengths: result.data.strengths,
            weaknesses: result.data.weaknesses,
            missingKeywords: result.data.missingKeywords,
            suggestions: result.data.suggestions,
            experienceSummary: result.data.experienceSummary,
            skillsSummary: result.data.skillsSummary,
            recruiterFeedback: result.data.recruiterFeedback,
            rawResponse: toRawResponseJson(result.rawResponse),
            analyzedAt: new Date(),
          }
        : {
            status: AnalysisStatus.FAILED,
            errorMessage: result.error || "Analysis failed",
            rawResponse: toRawResponseJson(result.rawResponse),
          },
    });
  }

  async getAnalysisByResume(resumeId: string, userId: string) {
    await requireOwnedResume(userId, resumeId);

    const analysis = await prisma.resumeAnalysis.findFirst({
      where: { resumeId, userId },
      orderBy: { createdAt: "desc" },
    });

    if (!analysis) {
      throw ApiError.notFound("No analysis found for this resume");
    }

    return analysis;
  }

  async getUserAnalyses(userId: string) {
    // Bounded, newest-first scan: a resume can be re-analyzed many times, so
    // the unbounded findMany would transfer every analysis ever run. The cap
    // sits far above any realistic list window.
    return prisma.resumeAnalysis.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 200,
      include: {
        resume: {
          select: { id: true, fileName: true },
        },
      },
    });
  }

  async deleteResumeAnalysis(analysisId: string, userId: string) {
    const deleted = await prisma.resumeAnalysis.deleteMany({
      where: { id: analysisId, userId },
    });

    if (deleted.count === 0) {
      throw ApiError.notFound("Resume analysis not found");
    }
  }

  async getLatestResumeAnalysis(userId: string) {
    const latestAnalysis = await prisma.resumeAnalysis.findFirst({
      // Pending/failed rows have analyzedAt = null; on PostgreSQL a DESC sort
      // places NULLs first, so without this filter the endpoint could return
      // an unfinished analysis instead of the newest completed one.
      where: { userId, analyzedAt: { not: null } },
      orderBy: { analyzedAt: "desc" },
      include: {
        resume: {
          select: { id: true, fileName: true },
        },
      },
    });

    if (!latestAnalysis) {
      throw ApiError.notFound("No resume analyses found for this user");
    }

    return latestAnalysis;
  }

  async getResumeRedFlags(userId: string, resumeId: string) {
    const analysis = await this.getAnalysisByResume(resumeId, userId);

    // In a real implementation we'd prompt Gemini specifically for formatting
    // and layout red flags. Here we derive them from the existing weaknesses array
    // to simulate catching critical CV mistakes.
    const redFlags: { type: "CRITICAL" | "HIGH" | "LOW"; issue: string }[] = [];

    if ((analysis.atsScore ?? 0) < 60) {
      redFlags.push({ type: "CRITICAL", issue: "Severe ATS parse failure. Use a standard single-column layout." });
    }

    let flaggedProofreading = false;
    let flaggedContact = false;
    for (const w of stringList(analysis.weaknesses)) {
      const weakPoint = w.toLowerCase();
      if (!flaggedProofreading && (weakPoint.includes("typo") || weakPoint.includes("grammar"))) {
        flaggedProofreading = true;
        redFlags.push({ type: "CRITICAL", issue: "Typos or grammatical errors detected. Needs proofreading." });
      }
      if (!flaggedContact && (weakPoint.includes("contact") || weakPoint.includes("email"))) {
        flaggedContact = true;
        redFlags.push({ type: "HIGH", issue: "Contact information may be missing or unreadable." });
      }
    }

    if (redFlags.length === 0) {
      redFlags.push({ type: "LOW", issue: "No major formatting red flags detected." });
    }

    return {
      resumeId,
      flagCount: redFlags.length,
      redFlags
    };
  }

  async getResumeKeywordOptimization(userId: string, resumeId: string) {
    const analysis = await this.getAnalysisByResume(resumeId, userId);

    // Simulate keyword optimization feature where we recommend
    // industry standard keywords based on the resume's missing keywords.
    // Drop blank entries so they cannot produce empty recommendations.
    const missingKeywords = stringList(analysis.missingKeywords)
      .map((keyword) => keyword.trim())
      .filter((keyword) => keyword.length > 0);

    if (missingKeywords.length === 0) {
      return {
        resumeId,
        score: 95,
        message: "Your resume is highly optimized for keywords!",
        recommendations: []
      };
    }

    const keywordImpacts = missingKeywords.map((kw, index) => ({
      keyword: kw,
      importance: index < 2 ? "HIGH" : "MEDIUM",
      impactScore: index < 2 ? "+10%" : "+5%",
      contextSuggestion: `Add '${kw}' to your skills section or a relevant project description.`
    }));

    const atsScore = analysis.atsScore ?? 0;

    return {
      resumeId,
      score: atsScore,
      message: `Adding these keywords could boost your ATS score to ${clampNumber(atsScore + 15, 0, 100)}`,
      recommendations: keywordImpacts
    };
  }

  async generateSmartResumeSummary(userId: string, resumeId: string) {
    const analysis = await this.getAnalysisByResume(resumeId, userId);

    // Simulate generating a quick 3-sentence summary for a recruiter
    const strengthsStr = stringList(analysis.strengths).slice(0, 2).join(" and ") || "their solid background";
    const experienceStr = analysis.experienceSummary?.trim() || "several years of relevant experience";
    const skillsStr = analysis.skillsSummary?.trim() || "their core technical skills";

    const summary = `A strong candidate with ${experienceStr}. They demonstrate notable proficiency in ${skillsStr}. They stand out for ${strengthsStr}, showcasing a track record of delivering results. This profile aligns well with standard requirements for mid-to-senior technical roles.`;

    return {
      resumeId,
      summaryText: summary,
      wordCount: summary.split(" ").length,
      suggestedUse: "Include this at the top of your LinkedIn profile or as your resume objective."
    };
  }

  async rewriteWeakVerbs(userId: string, resumeId: string) {
    const resume = await requireOwnedResume(userId, resumeId);
    const text = await readTextFileSafely(resume.filePath, "");
    if (typeof text !== "string" || text.trim().length === 0) {
      throw ApiError.badRequest("Resume text could not be read for verb analysis.");
    }

    const replacements: Record<string, string[]> = {
      "responsible for": ["Owned", "Led", "Drove"],
      "worked on": ["Built", "Delivered", "Shipped"],
      "helped with": ["Contributed to", "Accelerated", "Supported"],
      "assisted with": ["Partnered on", "Enabled", "Streamlined"],
      "duties included": ["Focused on", "Covered"],
      "in charge of": ["Directed", "Managed", "Oversaw"],
      "tasked with": ["Assigned to", "Executed"],
      "participated in": ["Drove", "Co-led", "Shaped"],
    };

    const lower = text.toLowerCase();
    const found: { phrase: string; occurrences: number; suggestedVerbs: string[] }[] = [];
    for (const [phrase, verbs] of Object.entries(replacements)) {
      let count = 0;
      let idx = lower.indexOf(phrase);
      while (idx !== -1) {
        count += 1;
        idx = lower.indexOf(phrase, idx + phrase.length);
      }
      if (count > 0) {
        found.push({ phrase, occurrences: count, suggestedVerbs: verbs });
      }
    }

    const totalWeakUsage = found.reduce((sum, f) => sum + f.occurrences, 0);

    return {
      resumeId,
      weakPhrasesFound: found,
      totalWeakUsage,
      message: found.length === 0
        ? "No passive duty language detected — bullets already lead with strong verbs."
        : `Found ${totalWeakUsage} passive phrase use(s); rewrite bullets to start with one of the suggested action verbs.`,
      analyzedAt: new Date().toISOString()
    };
  }
}
