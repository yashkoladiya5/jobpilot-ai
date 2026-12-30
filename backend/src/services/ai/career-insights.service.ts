import { AnalysisStatus, ApplicationStatus } from "@prisma/client";
import prisma from "../../config/prisma";
import { Prisma } from "@prisma/client";
import { clampNumber, percentOf } from "../../utils/math";
import { daysAgo } from "../../utils/dates";
import { ApiError } from "../../utils/ApiError";
import { requireUser } from "../../utils/user";
import { generateStructuredResponse } from "./gemini.client";
import { buildCareerInsightsPrompt, CareerDataInput } from "./prompts/career-insights.prompt";
import { careerInsightsSchema, CareerInsightsOutput } from "./schemas/career-insights.schema";
import { stringList } from "../../utils/collections";
import { startOfWeek } from "date-fns";

/**
 * Service responsible for aggregating user career data and leveraging AI
 * to generate personalized career insights and recommendations.
 */
export class CareerInsightsService {
  async computeInsights(userId: string, options?: { forceRefresh?: boolean }): Promise<CareerInsightsOutput> {
    const weekStart = startOfWeek(new Date(), { weekStartsOn: 1 });

    if (!options?.forceRefresh) {
      const existing = await prisma.careerInsight.findFirst({
        where: { userId, weekStart },
      });
      if (existing) {
        return {
          careerScore: existing.careerScore ?? 0,
          interviewReadiness: existing.interviewReadiness ?? 0,
          resumeStrength: existing.resumeStrength ?? 0,
          jobMatchQuality: existing.jobMatchQuality ?? 0,
          applicationSuccessRate: existing.applicationSuccessRate ?? 0,
          skillGaps: stringList(existing.skillGaps),
          recommendations: stringList(existing.recommendations),
        };
      }
    }

    const oneWeekAgo = daysAgo(7);

    // Truncate to local midnight so "this month" counts start at the same
    // instant on every call, not at the current time of day.
    const firstOfMonth = new Date();
    firstOfMonth.setHours(0, 0, 0, 0);
    firstOfMonth.setDate(1);

    // Shared filters: count and aggregate pairs always query the same rows.
    const scoredResumeAnalysesWhere = {
      userId,
      status: AnalysisStatus.COMPLETED,
      atsScore: { not: null },
    };
    const scoredJobAnalysesWhere = {
      userId,
      status: AnalysisStatus.COMPLETED,
      resumeMatchScore: { not: null },
    };

    const [
      totalApplications,
      applicationsByStatusRaw,
      recentApplications,
      interviewsThisMonth,
      offersThisMonth,
      rejected,
      totalResumes,
      analyzedResumes,
      avgAts,
      completedInterviews,
      avgInterviewScore,
      matchedJobs,
      avgMatch,
    ] = await Promise.all([
      prisma.jobApplication.count({ where: { userId } }),

      prisma.jobApplication.groupBy({
        by: ["status"],
        where: { userId },
        _count: true,
      }),

      prisma.jobApplication.count({
        where: { userId, appliedDate: { gte: oneWeekAgo } },
      }),

      prisma.jobApplication.count({
        where: { userId, status: ApplicationStatus.INTERVIEW, updatedAt: { gte: firstOfMonth } },
      }),

      prisma.jobApplication.count({
        where: { userId, status: ApplicationStatus.OFFER, updatedAt: { gte: firstOfMonth } },
      }),

      prisma.jobApplication.count({
        where: { userId, status: ApplicationStatus.REJECTED },
      }),

      prisma.resume.count({ where: { userId } }),

      prisma.resumeAnalysis.count({
        where: scoredResumeAnalysesWhere,
      }),

      prisma.resumeAnalysis.aggregate({
        where: scoredResumeAnalysesWhere,
        _avg: { atsScore: true },
      }),

      prisma.interviewSession.count({
        where: { userId, status: AnalysisStatus.COMPLETED },
      }),

      prisma.interviewResult.aggregate({
        where: { session: { userId } },
        _avg: { overallScore: true },
      }),

      prisma.jobAnalysis.count({
        where: scoredJobAnalysesWhere,
      }),

      prisma.jobAnalysis.aggregate({
        where: scoredJobAnalysesWhere,
        _avg: { resumeMatchScore: true },
      }),
    ]);

    const applicationsByStatus = applicationsByStatusRaw.map(s => ({
      status: s.status,
      count: s._count,
    }));

    const rejectionRate = percentOf(rejected, totalApplications);

    const careerData: CareerDataInput = {
      totalApplications,
      applicationsByStatus,
      recentApplications,
      interviewsThisMonth,
      offersThisMonth,
      rejectionRate,
      totalResumes,
      analyzedResumes,
      averageAtsScore: avgAts._avg.atsScore ?? null,
      matchedJobsCount: matchedJobs,
      averageMatchScore: avgMatch._avg.resumeMatchScore ?? null,
      completedInterviews,
      averageInterviewScore: avgInterviewScore._avg.overallScore ?? null,
    };

    const prompt = buildCareerInsightsPrompt(careerData);
    const response = await generateStructuredResponse(prompt, careerInsightsSchema);

    if (!response.success || !response.data) {
      return {
        careerScore: this.computeFallbackScore(careerData),
        interviewReadiness: completedInterviews > 0 ? clampNumber(completedInterviews * 20, 0, 100) : 20,
        resumeStrength: avgAts._avg.atsScore ?? 50,
        jobMatchQuality: avgMatch._avg.resumeMatchScore ?? 50,
        applicationSuccessRate: percentOf(offersThisMonth, totalApplications),
        skillGaps: [],
        recommendations: ["Upload and analyze your resume to get personalized recommendations."],
      };
    }

    await prisma.$transaction([
      // Refresh-in-place: replace any row for this week so repeated force
      // refreshes do not duplicate entries in the weekly history.
      prisma.careerInsight.deleteMany({
        where: { userId, weekStart },
      }),
      prisma.careerInsight.create({
        data: {
          userId,
          careerScore: response.data.careerScore,
          interviewReadiness: response.data.interviewReadiness,
          resumeStrength: response.data.resumeStrength,
          jobMatchQuality: response.data.jobMatchQuality,
          applicationSuccessRate: response.data.applicationSuccessRate,
          skillGaps: response.data.skillGaps,
          recommendations: response.data.recommendations,
          insightsData: careerData as unknown as Prisma.InputJsonValue,
          weekStart,
        },
      }),
    ]);

    return response.data;
  }

  async getLatestInsights(userId: string) {
    return prisma.careerInsight.findFirst({
      where: { userId },
      orderBy: { createdAt: "desc" },
    });
  }

  async getInsightsHistory(userId: string) {
    return prisma.careerInsight.findMany({
      where: { userId },
      orderBy: { weekStart: "desc" },
      take: 12,
    });
  }

  async deleteInsightsHistory(userId: string) {
    const deleted = await prisma.careerInsight.deleteMany({
      where: { userId },
    });

    return { count: deleted.count };
  }

  private computeFallbackScore(data: CareerDataInput): number {
    let score = 50;
    if (data.totalApplications > 0) score += 5;
    if (data.interviewsThisMonth > 0) score += 10;
    if (data.offersThisMonth > 0) score += 15;
    if (data.analyzedResumes > 0) score += 10;
    if (data.averageAtsScore !== null && data.averageAtsScore > 70) score += 10;
    if (data.averageMatchScore !== null && data.averageMatchScore > 70) score += 10;
    return clampNumber(score, 0, 100);
  }

  async generateSalaryNegotiationPlan(userId: string, currentSalary: number, offeredSalary: number) {
    await requireUser(userId);

    if (!Number.isFinite(currentSalary) || currentSalary < 0) {
      throw ApiError.badRequest("currentSalary must be a non-negative number.");
    }
    if (!Number.isFinite(offeredSalary) || offeredSalary <= 0) {
      throw ApiError.badRequest("offeredSalary must be a positive number.");
    }

    const upliftPercent = ((offeredSalary - currentSalary) / Math.max(currentSalary, 1)) * 100;

    let stance: "strong" | "balanced" | "diplomatic";
    if (offeredSalary < currentSalary) stance = "diplomatic";
    else if (upliftPercent >= 20) stance = "strong";
    else stance = "balanced";

    // Counter-offer target: typical negotiation headroom before walking away.
    const counterTarget = Math.round(
      offeredSalary * (stance === "strong" ? 1.1 : stance === "balanced" ? 1.08 : 1.15)
    );

    const steps = [
      "Anchor on market data: cite 2-3 comparable roles before naming a number.",
      `Ask for ${counterTarget.toLocaleString()} total, framing it around scope and outcomes.`,
      "Negotiate the whole package — equity, bonus, and remote flexibility count.",
      "Get the revised offer in writing before resigning from your current role.",
    ];

    return {
      userId,
      currentSalary,
      offeredSalary,
      upliftPercent: Math.round(upliftPercent * 10) / 10,
      stance,
      counterTarget,
      steps,
      message: stance === "diplomatic"
        ? "The offer is below your current pay — negotiate from value, not need."
        : stance === "strong"
          ? "Healthy uplift already — a strong stance can push 10% higher."
          : "Modest uplift — aim for the full band with a balanced approach.",
      generatedAt: new Date().toISOString()
    };
  }
}

export const careerInsightsService = new CareerInsightsService();
