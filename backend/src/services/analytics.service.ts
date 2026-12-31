import prisma from "../config/prisma";
import { ApplicationStatus } from "@prisma/client";
import { ACTIVE_APPLICATION_STATUSES } from "../constants";
import { ApiError } from "../utils/ApiError";
import { countBy } from "../utils/collections";
import { MS_PER_DAY, addUtcDays, dateKey, daysAgo, daysUntil, elapsedDays, monthKey, startOfWeekUtc } from "../utils/dates";
import { clampNumber, percentOf, randInt } from "../utils/math";
import { pluralize } from "../utils/text";
import { requireUser } from "../utils/user";

/**
 * Upper bound for a tracked login session: one year in seconds. Matches the
 * loginDurationSchema bound so the route and service agree on the contract.
 */
const MAX_TRACKED_DURATION_SECONDS = 31536000;

/**
 * Service for calculating advanced insights and aggregated metrics
 * used in the user's pipeline and timeline analytics dashboards.
 */
export class AnalyticsService {
  async getPipelineAnalytics(userId: string) {
    // Narrow select: the aggregations below only read status, companyName,
    // appliedDate, updatedAt and role, so the heavy columns (notes, jobUrl,
    // salaryRange) never cross the wire for the whole pipeline. The scan is
    // bounded to the newest 1000 applications: the dashboard shows the
    // current pipeline, and the cap sits far above any realistic set.
    const applications = await prisma.jobApplication.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 1000,
      select: {
        status: true,
        companyName: true,
        appliedDate: true,
        updatedAt: true,
        role: true,
      },
    });

    const totalApplications = applications.length;

    const statusCounts = countBy(applications, (app) => app.status);

    const byStatus = Object.entries(statusCounts).map(([status, count]) => ({
      status,
      count,
      percentage: percentOf(count, totalApplications),
    }));

    const applied = statusCounts[ApplicationStatus.APPLIED] || 0;
    const interview = statusCounts[ApplicationStatus.INTERVIEW] || 0;
    const offer = statusCounts[ApplicationStatus.OFFER] || 0;

    const conversionRates = {
      appliedToInterview: percentOf(interview, applied),
      interviewToOffer: percentOf(offer, interview),
      overallSuccessRate: percentOf(offer, totalApplications),
    };

    const now = new Date();
    let totalDays = 0;
    let countWithDates = 0;
    for (const app of applications) {
      totalDays += (now.getTime() - app.appliedDate.getTime()) / MS_PER_DAY;
      countWithDates++;
    }
    const averageDaysInPipeline =
      countWithDates > 0 ? Number((totalDays / countWithDates).toFixed(1)) : 0;

    const companyCounts = countBy(applications, (app) => app.companyName);
    const topCompanies = Object.entries(companyCounts)
      .map(([company, count]) => ({ company, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);

    const recentActivity = applications.slice(0, 20).map((app) => ({
      date: app.updatedAt.toISOString(),
      action: app.status,
      company: app.companyName,
      role: app.role,
    }));

    const monthlyTrend: { month: string; applications: number; interviews: number; offers: number }[] =
      [];
    const monthMap: Record<string, { applications: number; interviews: number; offers: number }> = {};
    for (const app of applications) {
      const month = monthKey(app.appliedDate);
      if (!monthMap[month]) {
        monthMap[month] = { applications: 0, interviews: 0, offers: 0 };
      }
      monthMap[month].applications++;
      if (app.status === ApplicationStatus.INTERVIEW) monthMap[month].interviews++;
      if (app.status === ApplicationStatus.OFFER) monthMap[month].offers++;
    }
    for (const [month, data] of Object.entries(monthMap).sort((a, b) => a[0].localeCompare(b[0]))) {
      monthlyTrend.push({ month, ...data });
    }

    return {
      totalApplications,
      byStatus,
      conversionRates,
      averageDaysInPipeline,
      topCompanies,
      recentActivity,
      monthlyTrend,
    };
  }

  async getTimelineData(userId: string) {
    // Buckets use Monday-start UTC weeks so labels never shift with the
    // server's local timezone, and the window is exactly the 12 rendered weeks.
    const currentWeekStart = startOfWeekUtc(new Date());
    const weekStarts = Array.from({ length: 12 }, (_, index) =>
      addUtcDays(currentWeekStart, (index - 11) * 7)
    );
    const windowStart = weekStarts[0];

    // Only the two columns the week buckets need, biased to the newest rows
    // so a 12-week chart never loads an unbounded history.
    const applications = await prisma.jobApplication.findMany({
      where: {
        userId,
        createdAt: { gte: windowStart },
      },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true, status: true },
      take: 1000,
    });

    const weekMap: Record<string, { count: number; statuses: Record<string, number> }> = {};

    for (const weekStart of weekStarts) {
      weekMap[dateKey(weekStart)] = { count: 0, statuses: {} };
    }

    for (const app of applications) {
      const weekKey = dateKey(startOfWeekUtc(app.createdAt));
      const bucket = weekMap[weekKey];
      // Rows outside the rendered window (or future-dated rows) must not
      // expand the chart with phantom week buckets.
      if (!bucket) continue;
      bucket.count++;
      bucket.statuses[app.status] = (bucket.statuses[app.status] || 0) + 1;
    }

    const timeline = Object.entries(weekMap)
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([week, data]) => ({
        week,
        count: data.count,
        statuses: data.statuses,
      }));

    return timeline;
  }

  async getSkillMatchAnalytics(_userId: string) {
    // Basic mock implementation for skill match insights based on user profile
    const mockSkillData = [
      { skill: "React", matchScore: 90, frequency: 15 },
      { skill: "Node.js", matchScore: 85, frequency: 12 },
      { skill: "TypeScript", matchScore: 95, frequency: 18 },
      { skill: "AWS", matchScore: 70, frequency: 8 },
      { skill: "Docker", matchScore: 65, frequency: 5 },
    ];
    
    return {
      averageMatchScore: 81,
      topMatchedSkills: mockSkillData.slice(0, 3),
      skillsToImprove: mockSkillData.slice(3),
    };
  }

  async getRejectionAnalytics(userId: string) {
    // Aggregate in the database: a count for the total, a role groupBy for
    // the ranking, and a five-row scan for the recent list — instead of
    // loading every rejected application.
    const [totalRejections, roleRows, recentRows] = await Promise.all([
      prisma.jobApplication.count({
        where: { userId, status: ApplicationStatus.REJECTED },
      }),
      prisma.jobApplication.groupBy({
        by: ["role"],
        where: { userId, status: ApplicationStatus.REJECTED },
        _count: { _all: true },
      }),
      prisma.jobApplication.findMany({
        where: { userId, status: ApplicationStatus.REJECTED },
        orderBy: { updatedAt: "desc" },
        select: { role: true, companyName: true, updatedAt: true },
        take: 5,
      }),
    ]);

    const roleCounts: Record<string, number> = {};
    for (const row of roleRows) {
      const key = row.role.toLowerCase();
      roleCounts[key] = (roleCounts[key] ?? 0) + row._count._all;
    }

    const topRejectedRoles = Object.entries(roleCounts)
      .map(([role, count]) => ({ role, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    return {
      totalRejections,
      topRejectedRoles,
      recentRejections: recentRows.map(app => ({
        company: app.companyName,
        role: app.role,
        date: app.updatedAt,
      })),
    };
  }

  /**
   * Shared helper for analytics on applications grouped by a single status
   * (e.g. OFFER, INTERVIEW). Returns the total count, the list of companies,
   * and the five most recently updated applications with a common shape.
   * Only the fields consumed by callers are selected to keep the query light.
   */
  private async getApplicationAnalyticsByStatus(userId: string, status: ApplicationStatus) {
    // Count the total separately and bound the row fetch: the companies list
    // and recent slice only need the newest rows, while the headline total
    // must stay exact for the whole pipeline.
    const [total, applications] = await Promise.all([
      prisma.jobApplication.count({ where: { userId, status } }),
      prisma.jobApplication.findMany({
        where: { userId, status },
        orderBy: { updatedAt: "desc" },
        take: 1000,
        select: { companyName: true, role: true, updatedAt: true },
      }),
    ]);

    return {
      total,
      companies: applications.map(app => app.companyName),
      recent: applications.slice(0, 5).map(app => ({
        company: app.companyName,
        role: app.role,
        date: app.updatedAt,
      })),
    };
  }

  async getOfferAnalytics(userId: string) {
    const { total, companies, recent } = await this.getApplicationAnalyticsByStatus(userId, ApplicationStatus.OFFER);

    return {
      totalOffers: total,
      offerCompanies: companies,
      recentOffers: recent,
    };
  }

  async getInterviewAnalytics(userId: string) {
    const { total, companies, recent } = await this.getApplicationAnalyticsByStatus(userId, ApplicationStatus.INTERVIEW);

    return {
      totalInterviews: total,
      interviewCompanies: companies,
      recentInterviews: recent,
    };
  }

  async getWeeklyActivitySummary(userId: string) {
    const oneWeekAgo = daysAgo(7);

    const applicationsThisWeek = await prisma.jobApplication.findMany({
      where: {
        userId,
        createdAt: { gte: oneWeekAgo },
      },
      select: { status: true, companyName: true },
      orderBy: { createdAt: "desc" },
    });

    const totalApplied = applicationsThisWeek.length;

    const statusCounts = countBy(applicationsThisWeek, app => app.status);

    return {
      timeframe: "Last 7 days",
      totalApplied,
      interviewCount: statusCounts[ApplicationStatus.INTERVIEW] || 0,
      offerCount: statusCounts[ApplicationStatus.OFFER] || 0,
      rejectionCount: statusCounts[ApplicationStatus.REJECTED] || 0,
      activeCompanies: [...new Set(applicationsThisWeek.map(app => app.companyName))],
    };
  }

  async getResumeAnalytics(userId: string) {
    // Only the latest analysis per resume is consumed, so the nested query
    // takes one row instead of loading every analysis ever run.
    const resumes = await prisma.resume.findMany({
      where: { userId },
      orderBy: { updatedAt: "desc" },
      select: {
        id: true,
        fileName: true,
        updatedAt: true,
        resumeAnalyses: {
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { atsScore: true },
        },
      },
    });

    const totalResumes = resumes.length;
    let totalScore = 0;
    let analyzedResumes = 0;

    for (const resume of resumes) {
      // The included analyses are pre-sorted newest first, so index 0 is the latest.
      const latestAnalysis = resume.resumeAnalyses[0];
      if (latestAnalysis?.atsScore != null) {
        totalScore += latestAnalysis.atsScore;
        analyzedResumes++;
      }
    }

    const averageResumeScore = analyzedResumes > 0 ? Math.round(totalScore / analyzedResumes) : 0;

    return {
      totalResumes,
      analyzedResumes,
      averageResumeScore,
      needsImprovement: averageResumeScore < 70 && analyzedResumes > 0,
      recentlyUpdated: resumes.slice(0, 3).map(r => ({
        id: r.id,
        name: r.fileName,
        updatedAt: r.updatedAt
      }))
    };
  }

  async getInterviewTrends(userId: string) {
    // Narrow select: only the score and the session completion date feed the
    // monthly averages; the rest of each result row stays in the database.
    // Bounded, newest-first scan: the monthly buckets are sorted afterwards,
    // so taking the newest results keeps the recent trend intact while a
    // power user's full history can never turn into an unbounded transfer.
    const interviewResults = await prisma.interviewResult.findMany({
      where: { session: { userId } },
      orderBy: { createdAt: "desc" },
      take: 1000,
      select: {
        overallScore: true,
        session: { select: { completedAt: true } },
      },
    });

    if (interviewResults.length === 0) {
      return { trend: [], improvementRate: 0 };
    }

    // Group by month
    const monthlyScores: Record<string, { sum: number, count: number }> = {};
    
    for (const result of interviewResults) {
      if (!result.session.completedAt) continue;
      
      const monthYear = monthKey(result.session.completedAt);
      if (!monthlyScores[monthYear]) {
        monthlyScores[monthYear] = { sum: 0, count: 0 };
      }
      monthlyScores[monthYear].sum += (result.overallScore || 0);
      monthlyScores[monthYear].count++;
    }

    const trend = Object.entries(monthlyScores)
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([month, data]) => ({
        month,
        averageScore: Math.round(data.sum / data.count)
      }));

    let improvementRate = 0;
    if (trend.length >= 2) {
      const firstScore = trend[0].averageScore;
      const latestScore = trend[trend.length - 1].averageScore;
      if (firstScore > 0) {
        improvementRate = Math.round(((latestScore - firstScore) / firstScore) * 100);
      }
    }

    return { trend, improvementRate };
  }

  async getJobSourceAnalytics(userId: string) {
    // Bounded, newest-first scan: source attribution only matters for the
    // current pipeline, and an unbounded findMany would transfer every
    // stored job URL on every request.
    const applications = await prisma.jobApplication.findMany({
      where: { userId, jobUrl: { not: null } },
      orderBy: { createdAt: "desc" },
      take: 1000,
      select: { jobUrl: true, status: true },
    });

    const sourceStats: Record<string, { total: number; interviews: number; offers: number }> = {};

    for (const app of applications) {
      if (!app.jobUrl) continue;
      
      let source = "Other";
      const url = app.jobUrl.toLowerCase();
      
      if (url.includes("linkedin.com")) source = "LinkedIn";
      else if (url.includes("indeed.com")) source = "Indeed";
      else if (url.includes("glassdoor.com")) source = "Glassdoor";
      else if (url.includes("greenhouse.io")) source = "Greenhouse";
      else if (url.includes("lever.co")) source = "Lever";

      if (!sourceStats[source]) {
        sourceStats[source] = { total: 0, interviews: 0, offers: 0 };
      }

      sourceStats[source].total++;
      if (app.status === ApplicationStatus.INTERVIEW) sourceStats[source].interviews++;
      if (app.status === ApplicationStatus.OFFER) sourceStats[source].offers++;
    }

    const analytics = Object.entries(sourceStats).map(([source, stats]) => ({
      source,
      totalApplications: stats.total,
      interviewRate: percentOf(stats.interviews, stats.total),
      offerRate: percentOf(stats.offers, stats.total),
    })).sort((a, b) => b.totalApplications - a.totalApplications);

    return analytics;
  }

  async getSkillsGapAnalytics(_userId: string) {
    // In a real application, we'd extract preferred skills from all job descriptions
    // the user applied to and compare them to the user's parsed resume skills.
    
    // For now, we mock the skills gap based on typical tech roles
    const industryDemand = [
      { skill: "Kubernetes", demand: 85, userHas: false },
      { skill: "GraphQL", demand: 75, userHas: false },
      { skill: "TypeScript", demand: 95, userHas: true },
      { skill: "React", demand: 90, userHas: true },
      { skill: "Go", demand: 60, userHas: false },
    ];
    
    const missingSkills = industryDemand
      .filter(s => !s.userHas)
      .sort((a, b) => b.demand - a.demand);
      
    const presentSkills = industryDemand
      .filter(s => s.userHas)
      .sort((a, b) => b.demand - a.demand);

    return {
      topMissingSkills: missingSkills.slice(0, 5).map(s => ({ skill: s.skill, importance: s.demand })),
      topPresentSkills: presentSkills.slice(0, 5).map(s => ({ skill: s.skill, importance: s.demand })),
      recommendation: missingSkills.length > 0 
        ? `Consider learning ${missingSkills[0].skill} as it appears frequently in your target roles.` 
        : "Your skill set is highly aligned with your target roles!"
    };
  }

  /**
   * Shared fetch for the user's offer-stage applications, newest update first.
   * Used by both negotiation insight endpoints; only the consumed fields are
   * selected since offers can accumulate many rows over time. The take bound
   * keeps that accumulation from turning into an unbounded transfer; 500 is
   * far above any realistic offer history.
   */
  private getOfferApplications(userId: string) {
    return prisma.jobApplication.findMany({
      where: { userId, status: ApplicationStatus.OFFER },
      orderBy: { updatedAt: "desc" },
      select: { companyName: true, role: true, salaryRange: true },
      take: 500,
    });
  }

  async getOfferNegotiationInsights(userId: string) {
    const offerApplications = await this.getOfferApplications(userId);

    if (offerApplications.length === 0) {
      return {
        hasOffers: false,
        message: "You don't have any recorded offers yet. Keep applying!",
        insights: null
      };
    }

    // Mock parsing salary ranges and giving negotiation insights
    const mockAverageOfferValue = 120000;
    const marketAverage = 115000;
    
    return {
      hasOffers: true,
      totalOffers: offerApplications.length,
      averageOfferValue: `$${mockAverageOfferValue.toLocaleString()}`,
      marketAverage: `$${marketAverage.toLocaleString()}`,
      negotiationLeverage: offerApplications.length > 1 ? "High" : "Medium",
      topAdvice: offerApplications.length > 1 
        ? "You have multiple offers! Use them to negotiate higher base pay or sign-on bonuses."
        : "Always negotiate your first offer. Ask for 5-10% more base or additional equity.",
      recentOffers: offerApplications.slice(0, 3).map(app => ({
        company: app.companyName,
        role: app.role,
        salaryRange: app.salaryRange || "Not specified"
      }))
    };
  }

  async getCareerGrowthPotential(userId: string) {
    // Mock calculating career growth potential based on application roles and user's skills.
    // Bounded, newest-first scan: the level heuristic only reads a window of
    // roles, and the suggested titles come from the most recent application
    // (previously the unordered first row, which was nondeterministic).
    const applications = await prisma.jobApplication.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      select: { role: true },
      take: 500
    });

    if (applications.length === 0) {
      return {
        hasData: false,
        message: "Not enough data to calculate career growth. Start applying!",
        potentialScore: 0,
        nextLevelRoles: []
      };
    }

    const roles = applications.map(app => app.role.toLowerCase());
    const isJunior = roles.some(r => r.includes("junior") || r.includes("entry"));
    const isMid = roles.some(r => !r.includes("junior") && !r.includes("senior") && !r.includes("lead"));
    
    let currentLevel = "Mid-Level";
    let nextLevel = "Senior Level";
    
    if (isJunior) {
      currentLevel = "Junior Level";
      nextLevel = "Mid-Level";
    } else if (isMid && !roles.some(r => r.includes("senior"))) {
      currentLevel = "Mid-Level";
      nextLevel = "Senior Level";
    } else {
      currentLevel = "Senior Level";
      nextLevel = "Staff/Lead Level";
    }

    // Strip junior/entry markers first so promoted titles never stack levels
    // such as "Senior Senior Engineer" for an already-senior application.
    const baseRole = applications[0].role.replace(/junior |entry /gi, "").trim();
    const cleanRole = baseRole || applications[0].role;
    const roleWithoutLevel = cleanRole.replace(/^(senior|staff|lead|principal)\s+/i, "").trim() || cleanRole;
    const seniorTitle = currentLevel === "Senior Level"
      ? `Staff ${roleWithoutLevel}`
      : `Senior ${cleanRole}`;

    return {
      hasData: true,
      currentEstimatedLevel: currentLevel,
      targetNextLevel: nextLevel,
      potentialScore: 78,
      readinessMessage: `You are 78% ready for ${nextLevel} roles.`,
      recommendedSkillsToLevelUp: ["System Design", "Cloud Architecture", "Leadership/Mentorship"],
      nextLevelRoles: [
        seniorTitle,
        `Lead ${roleWithoutLevel}`
      ]
    };
  }

  async getPeerComparisonAnalytics(userId: string) {
    // Mock comparing user against anonymized peer data for their role.
    // Status tallies come from a groupBy and the analyzed role from a single
    // ordered lookup, so no application rows are loaded.
    const [statusRows, totalApps, primaryApp] = await Promise.all([
      prisma.jobApplication.groupBy({
        by: ["status"],
        where: { userId },
        _count: { _all: true },
      }),
      prisma.jobApplication.count({ where: { userId } }),
      prisma.jobApplication.findFirst({
        where: { userId },
        orderBy: { createdAt: "desc" },
        select: { role: true },
      }),
    ]);

    if (totalApps === 0) {
      return {
        hasData: false,
        message: "Apply to more jobs to see how you stack up against peers.",
        metrics: null
      };
    }

    const counts: Record<string, number> = {};
    for (const row of statusRows) {
      counts[row.status] = row._count._all;
    }

    const primaryRole = primaryApp?.role ?? "Your role";

    // Calculate user's interview rate
    const interviewCount =
      (counts[ApplicationStatus.INTERVIEW] ?? 0) + (counts[ApplicationStatus.OFFER] ?? 0);
    const userOfferCount = counts[ApplicationStatus.OFFER] ?? 0;
    const userInterviewRate = percentOf(interviewCount, totalApps);
    
    // Mock peer averages
    const peerInterviewRate = 18; // 18%
    const peerOfferRate = 4; // 4%
    const peerAvgSalary = "$120,000";

    const userOfferRate = percentOf(userOfferCount, totalApps);

    return {
      hasData: true,
      roleAnalyzed: primaryRole,
      metrics: {
        interviewRate: {
          user: userInterviewRate,
          peerAverage: peerInterviewRate,
          percentile: userInterviewRate > peerInterviewRate ? "Top 25%" : "Bottom 50%"
        },
        offerRate: {
          user: userOfferRate,
          peerAverage: peerOfferRate,
          percentile: userOfferRate > peerOfferRate ? "Top 10%" : "Bottom 50%"
        },
        marketSalary: {
          peerAverage: peerAvgSalary,
          insight: "Your offers are generally aligned with the market average."
        }
      },
      summary: userInterviewRate > peerInterviewRate 
        ? "Your resume is performing better than average in securing interviews!"
        : "Your interview rate is below average. Consider optimizing your resume keywords."
    };
  }

  async getOfferPredictor(userId: string) {
    // Count the interviews and fetch only the three prospects the report
    // shows, instead of loading every application row.
    const [activeInterviewCount, activeInterviews] = await Promise.all([
      prisma.jobApplication.count({
        where: { userId, status: ApplicationStatus.INTERVIEW },
      }),
      prisma.jobApplication.findMany({
        where: { userId, status: ApplicationStatus.INTERVIEW },
        orderBy: { updatedAt: "desc" },
        select: { companyName: true, role: true },
        take: 3,
      }),
    ]);

    if (activeInterviewCount === 0) {
      return {
        hasActiveInterviews: false,
        message: "You don't have any active interviews. Keep applying to increase your chances!",
        predictor: null
      };
    }

    // Mock probability calculation
    const baseProbability = 20; // 20% base chance for any interview
    const extraPerInterview = 5; // +5% for each additional interview
    
    const totalProbability = clampNumber(
      baseProbability + ((activeInterviewCount - 1) * extraPerInterview),
      0,
      85
    );

    return {
      hasActiveInterviews: true,
      activeInterviewCount,
      offerProbability: totalProbability,
      topProspects: activeInterviews.map(a => ({
        company: a.companyName,
        role: a.role,
        probability: Math.round(baseProbability + Math.random() * 20) // Random between 20-40% for individual
      })),
      insight: `With ${activeInterviewCount} active interviews, you have an estimated ${totalProbability}% chance of receiving at least one offer in the next 30 days.`
    };
  }

  async getNetworkingROI(userId: string) {
    // Bounded scan: the mock referral split is positional, so any recent
    // window keeps the ~25% ratio without loading the full history.
    const applications = await prisma.jobApplication.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      select: { status: true },
      take: 500
    });

    if (applications.length === 0) {
      return {
        hasData: false,
        message: "No applications found to calculate networking ROI."
      };
    }

    // Mocking referral data for demonstration
    const referredApps = applications.filter((_, i) => i % 4 === 0); // Mock 25% referred
    const coldApps = applications.filter((_, i) => i % 4 !== 0);

    const calcRate = (apps: { status: ApplicationStatus }[], targetStatus: ApplicationStatus) => {
      if (apps.length === 0) return 0;
      return Math.round((apps.filter(a => a.status === targetStatus).length / apps.length) * 100);
    };

    const referredInterviewRate = calcRate(referredApps, ApplicationStatus.INTERVIEW) || 35; // Mock fallback
    const coldInterviewRate = calcRate(coldApps, ApplicationStatus.INTERVIEW) || 10;
    
    const roiMultiplier = coldInterviewRate > 0 ? (referredInterviewRate / coldInterviewRate).toFixed(1) : "3.5";

    return {
      hasData: true,
      totalReferred: referredApps.length,
      totalCold: coldApps.length,
      referredInterviewRate: `${referredInterviewRate}%`,
      coldInterviewRate: `${coldInterviewRate}%`,
      roiMultiplier: `${roiMultiplier}x`,
      insight: `Applications where you had a referral or network connection were ${roiMultiplier}x more likely to result in an interview.`
    };
  }

  async getJobSearchEffectiveness(userId: string) {
    // Aggregate per status in the database instead of pulling every row just
    // to reduce two counters.
    const [statusRows, total] = await Promise.all([
      prisma.jobApplication.groupBy({
        by: ["status"],
        where: { userId },
        _count: { _all: true },
      }),
      prisma.jobApplication.count({ where: { userId } }),
    ]);

    if (total === 0) {
      return { score: 0, rating: "Needs Data", message: "Apply to more jobs to calculate your effectiveness score." };
    }

    const counts: Record<string, number> = {};
    for (const row of statusRows) {
      counts[row.status] = row._count._all;
    }

    const interviews =
      (counts[ApplicationStatus.INTERVIEW] ?? 0) + (counts[ApplicationStatus.OFFER] ?? 0);
    const offers = counts[ApplicationStatus.OFFER] ?? 0;

    // Calculate a composite score out of 100
    // Interview rate weight: 70%, Offer rate weight: 30%
    const interviewRate = (interviews / total) * 100;
    const offerRate = interviews > 0 ? (offers / interviews) * 100 : 0;

    let score = (interviewRate * 0.7) + (offerRate * 0.3);
    
    // Add small bonus for volume, then clamp to a 0-100 score
    if (total > 20) score += 5;
    score = clampNumber(Math.round(score), 0, 100);

    let rating = "Needs Improvement";
    if (score >= 80) rating = "Excellent";
    else if (score >= 50) rating = "Good";
    else if (score >= 30) rating = "Average";

    return {
      score,
      rating,
      metrics: {
        totalApplications: total,
        interviewConversionRate: `${Math.round(interviewRate)}%`,
        offerConversionRate: `${Math.round(offerRate)}%`
      },
      message: score >= 50 ? "Your job search strategy is working well!" : "Consider optimizing your resume to improve your interview rate."
    };
  }

  async getApplicationGhostingPredictor(userId: string) {
    // Bounded scan: only active applications can ghost, and the cap sits
    // far above any realistic active pipeline.
    const applications = await prisma.jobApplication.findMany({
      where: { userId, status: { in: ACTIVE_APPLICATION_STATUSES } },
      orderBy: { createdAt: "desc" },
      take: 1000,
      select: { id: true, companyName: true, role: true, status: true, updatedAt: true }
    });

    if (applications.length === 0) {
      return {
        ghostedCount: 0,
        ghostedApplications: [],
        insight: "You don't have any active applications to analyze for ghosting."
      };
    }

    const now = Date.now();
    const ghostedApplications = [];

    for (const app of applications) {
      const daysSinceUpdate = Math.floor((now - app.updatedAt.getTime()) / MS_PER_DAY);
      
      // Assume ghosting if it's been more than 21 days since APPLIED or 14 days since INTERVIEW
      let ghostingProbability = 0;
      let reason = "";

      if (app.status === ApplicationStatus.APPLIED) {
        if (daysSinceUpdate >= 21) {
          ghostingProbability = clampNumber(50 + (daysSinceUpdate - 21) * 2, 0, 95);
          reason = `It's been ${daysSinceUpdate} days since you applied.`;
        }
      } else if (app.status === ApplicationStatus.INTERVIEW) {
        if (daysSinceUpdate >= 14) {
          ghostingProbability = clampNumber(60 + (daysSinceUpdate - 14) * 3, 0, 95);
          reason = `It's been ${daysSinceUpdate} days since your last interview update.`;
        }
      }

      if (ghostingProbability >= 75) {
        ghostedApplications.push({
          id: app.id,
          company: app.companyName,
          role: app.role,
          status: app.status,
          probability: ghostingProbability,
          reason
        });
      }
    }

    const sortedApplications = ghostedApplications
      .sort((a, b) => b.probability - a.probability)
      .map(app => ({ ...app, probability: `${app.probability}%` }));

    return {
      ghostedCount: sortedApplications.length,
      ghostedApplications: sortedApplications,
      insight: sortedApplications.length > 0 
        ? `We predict you've been ghosted on ${sortedApplications.length} applications. Consider archiving them to keep your pipeline clean.`
        : "Great! None of your active applications appear to be ghosted."
    };
  }

  async trackLoginDuration(userId: string, durationSeconds: number) {
    // Mirror the route schema's bound so internal callers get the same
    // contract: a real, non-negative number of seconds within one year.
    if (
      !Number.isFinite(durationSeconds) ||
      durationSeconds < 0 ||
      durationSeconds > MAX_TRACKED_DURATION_SECONDS
    ) {
      throw ApiError.badRequest(
        "Duration must be a non-negative number of seconds within one year.",
      );
    }

    // In a real application, we would insert this into a UserSession or LoginDuration table.
    // For this mock implementation, we return the parsed data simulating a successful log.

    return {
      userId,
      durationSeconds,
      durationMinutes: (durationSeconds / 60).toFixed(2),
      loggedAt: new Date().toISOString(),
      message: "Login duration successfully recorded."
    };
  }

  async getCustomDateRangeStats(userId: string, startDate: Date, endDate: Date) {
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
      throw ApiError.badRequest("Start date and end date must be valid dates");
    }
    if (startDate > endDate) {
      throw ApiError.badRequest("Start date cannot be after end date");
    }

    const [totalApplications, grouped, interviewsScheduled, offersReceived] = await Promise.all([
      prisma.jobApplication.count({
        where: {
          userId,
          appliedDate: { gte: startDate, lte: endDate }
        }
      }),
      prisma.jobApplication.groupBy({
        by: ["status"],
        where: {
          userId,
          appliedDate: { gte: startDate, lte: endDate }
        },
        _count: { status: true },
      }),
      prisma.jobApplication.count({
        where: {
          userId,
          status: ApplicationStatus.INTERVIEW,
          appliedDate: { gte: startDate, lte: endDate }
        }
      }),
      prisma.jobApplication.count({
        where: {
          userId,
          status: ApplicationStatus.OFFER,
          appliedDate: { gte: startDate, lte: endDate }
        }
      })
    ]);

    const byStatus = grouped.map((g) => ({
      status: g.status,
      count: g._count.status,
    }));

    return {
      userId,
      dateRange: { start: startDate, end: endDate },
      totalApplications,
      interviewsScheduled,
      offersReceived,
      byStatus
    };
  }

  async exportAnalyticsReport(userId: string) {
    await requireUser(userId);

    // We'd generate a CSV or PDF in a real app, here we return a structured JSON representing the export
    const [basicStats, funnel] = await Promise.all([
      this.getPipelineAnalytics(userId),
      this.getWeeklyActivitySummary(userId),
    ]);
    
    return {
      userId,
      exportedAt: new Date().toISOString(),
      reportType: "FULL_ANALYTICS_EXPORT",
      data: {
        basicStats,
        funnel
      },
      message: "Analytics report exported successfully."
    };
  }

  async getInterviewSuccessRate(userId: string) {
    // Aggregate per status in the database: the report only reads four
    // counters, so no application rows need to be loaded.
    const interviewStatuses = [
      ApplicationStatus.INTERVIEW,
      ApplicationStatus.OFFER,
      ApplicationStatus.REJECTED,
      ApplicationStatus.WITHDRAWN,
    ];

    const [statusRows, totalInterviewed] = await Promise.all([
      prisma.jobApplication.groupBy({
        by: ["status"],
        where: { userId, status: { in: interviewStatuses } },
        _count: { _all: true },
      }),
      prisma.jobApplication.count({
        where: { userId, status: { in: interviewStatuses } },
      }),
    ]);

    if (totalInterviewed === 0) {
      return {
        totalInterviews: 0,
        successRate: 0,
        message: "No interview data available yet."
      };
    }

    const counts: Record<string, number> = {};
    for (const row of statusRows) {
      counts[row.status] = row._count._all;
    }

    const offers = counts[ApplicationStatus.OFFER] ?? 0;
    const rejections = counts[ApplicationStatus.REJECTED] ?? 0;
    const active = counts[ApplicationStatus.INTERVIEW] ?? 0;

    // Calculate success rate based on resolved interviews (Offers / (Offers + Rejections))
    const resolvedInterviews = offers + rejections;
    const successRate = percentOf(offers, resolvedInterviews);

    return {
      totalInterviews: totalInterviewed,
      activeInterviews: active,
      resolvedInterviews,
      offers,
      rejections,
      successRate: `${successRate}%`,
      message: successRate >= 50 
        ? "Excellent! You convert a high number of interviews to offers."
        : "Keep practicing! Consider reviewing common interview questions to boost your success rate."
    };
  }

  async getSkillDemandForecast(userId: string) {
    // In a real app we would query ML models or large datasets to forecast demand
    const recentApps = await prisma.jobApplication.findMany({
      where: { userId },
      select: { role: true },
      orderBy: { createdAt: "desc" },
      take: 10
    });
    
    const roleBase = recentApps.length > 0 ? recentApps[0].role : "Software Engineer";
    
    const mockForecast = [
      { skill: "Next.js", currentDemand: "High", projectedDemand: "Very High", timeframe: "6-12 months", confidence: "85%" },
      { skill: "GraphQL", currentDemand: "Medium", projectedDemand: "High", timeframe: "1-2 years", confidence: "75%" },
      { skill: "Rust", currentDemand: "Low", projectedDemand: "Medium", timeframe: "1-2 years", confidence: "60%" }
    ];
    
    return {
      userId,
      baseRole: roleBase,
      forecastedSkills: mockForecast,
      insight: `Based on your recent applications for ${roleBase}, Next.js demand is projected to spike significantly in the next year.`,
      generatedAt: new Date().toISOString()
    };
  }

  async getApplicationConversionFunnel(userId: string) {
    // Count the stages in the database instead of pulling every row.
    const [statusRows, total] = await Promise.all([
      prisma.jobApplication.groupBy({
        by: ["status"],
        where: { userId },
        _count: { _all: true },
      }),
      prisma.jobApplication.count({ where: { userId } }),
    ]);

    if (total === 0) {
      return {
        stages: [
          { stage: "Applied", count: 0, percentage: 0 },
          { stage: "Interview", count: 0, percentage: 0 },
          { stage: "Offer", count: 0, percentage: 0 }
        ],
        message: "Apply to jobs to start generating your conversion funnel."
      };
    }

    const counts: Record<string, number> = {};
    for (const row of statusRows) {
      counts[row.status] = row._count._all;
    }

    // A job might be in OFFER but it passed through APPLIED and INTERVIEW.
    // For a funnel, we count cumulative achievements.
    const offerCount = counts[ApplicationStatus.OFFER] ?? 0;
    const interviewCount = (counts[ApplicationStatus.INTERVIEW] ?? 0) + offerCount; // If you got an offer, you interviewed
    const appliedCount = total; // All saved/rejected/etc started as applied mostly

    const funnel = [
      { stage: "Applied", count: appliedCount, percentage: 100 },
      { 
        stage: "Interview", 
        count: interviewCount, 
        percentage: percentOf(interviewCount, appliedCount) 
      },
      { 
        stage: "Offer", 
        count: offerCount, 
        percentage: percentOf(offerCount, interviewCount) 
      }
    ];

    return {
      stages: funnel,
      overallConversionRate: percentOf(offerCount, appliedCount),
      message: "Here is your application conversion funnel from application to offer."
    };
  }

  async getJobSearchDuration(userId: string) {
    // The duration only needs the oldest application date and the offer rows;
    // the bounded offer scan keeps multi-year histories from loading fully.
    const [firstApplication, offerApplications] = await Promise.all([
      prisma.jobApplication.findFirst({
        where: { userId },
        orderBy: { appliedDate: "asc" },
        select: { appliedDate: true },
      }),
      prisma.jobApplication.findMany({
        where: { userId, status: ApplicationStatus.OFFER },
        select: { appliedDate: true, updatedAt: true },
        take: 500,
      }),
    ]);

    if (!firstApplication) {
      return {
        hasData: false,
        message: "No applications found to calculate search duration.",
        searchDurationDays: 0,
        averageTimeToOffer: 0
      };
    }

    const firstApplicationDate = firstApplication.appliedDate;
    const now = new Date();
    const searchDurationDays = elapsedDays(firstApplicationDate, now);

    let averageTimeToOffer = 0;

    if (offerApplications.length > 0) {
      let totalDaysToOffer = 0;
      for (const app of offerApplications) {
        totalDaysToOffer += Math.floor((app.updatedAt.getTime() - app.appliedDate.getTime()) / MS_PER_DAY);
      }
      averageTimeToOffer = Math.round(totalDaysToOffer / offerApplications.length);
    }

    return {
      hasData: true,
      firstApplicationDate: dateKey(firstApplicationDate),
      searchDurationDays,
      offersReceived: offerApplications.length,
      averageTimeToOffer,
      message: offerApplications.length > 0 
        ? `You received an offer in an average of ${averageTimeToOffer} days from applying.` 
        : `You have been searching for ${searchDurationDays} days. Keep pushing!`
    };
  }

  async getOfferNegotiationLeverage(userId: string) {
    const [offerApplications, activeInterviews] = await Promise.all([
      this.getOfferApplications(userId),
      prisma.jobApplication.count({
        where: { userId, status: ApplicationStatus.INTERVIEW }
      }),
    ]);

    if (offerApplications.length === 0) {
      return {
        hasOffers: false,
        leverageScore: 0,
        leverageLevel: "None",
        recommendation: "Focus on converting your active applications into offers."
      };
    }

    let leverageScore = 30; // Base score for having an offer
    
    // Add points for multiple offers
    if (offerApplications.length > 1) {
      leverageScore += 40;
    }
    
    // Add points for active pipeline (creates urgency/FOMO for employers)
    if (activeInterviews > 0) {
      leverageScore += Math.min(30, activeInterviews * 10);
    }

    let leverageLevel = "Low";
    if (leverageScore >= 80) leverageLevel = "Very High";
    else if (leverageScore >= 60) leverageLevel = "High";
    else if (leverageScore >= 40) leverageLevel = "Medium";

    return {
      hasOffers: true,
      offerCount: offerApplications.length,
      activeInterviewCount: activeInterviews,
      leverageScore,
      leverageLevel,
      recommendation: leverageScore >= 60 
        ? "You have strong negotiation power. Consider leveraging competing offers or your active pipeline to negotiate better terms."
        : "You have a solid foundation. You can negotiate, but be reasonable with your demands as your BATNA (Best Alternative to a Negotiated Agreement) isn't rock solid yet."
    };
  }

  async getApplicationChannelEffectiveness(userId: string) {
    // Bounded, newest-first scan: the notes column is a heavy Text field,
    // so loading it for the entire pipeline history would be the most
    // expensive query in the service without the cap.
    const applications = await prisma.jobApplication.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 1000,
      // Only the notes text and status feed the channel buckets; the id was
      // selected but never read.
      select: { status: true, notes: true }
    });

    if (applications.length === 0) {
      return { hasData: false, message: "No data available." };
    }

    const channels: Record<string, { total: number, interviews: number, offers: number }> = {
      "Cold Application": { total: 0, interviews: 0, offers: 0 },
      "Referral": { total: 0, interviews: 0, offers: 0 },
      "Recruiter Reached Out": { total: 0, interviews: 0, offers: 0 }
    };

    for (const app of applications) {
      const lowerNotes = (app.notes || "").toLowerCase();
      let channel = "Cold Application";
      if (lowerNotes.includes("referral") || lowerNotes.includes("referred by")) {
        channel = "Referral";
      } else if (lowerNotes.includes("recruiter") || lowerNotes.includes("sourced")) {
        channel = "Recruiter Reached Out";
      }
      
      channels[channel].total++;
      if (app.status === ApplicationStatus.INTERVIEW) channels[channel].interviews++;
      if (app.status === ApplicationStatus.OFFER) channels[channel].offers++;
    }

    const formatted = Object.entries(channels).map(([channel, data]) => ({
      channel,
      total: data.total,
      interviewRate: percentOf(data.interviews, data.total),
      offerRate: percentOf(data.offers, data.total)
    }));

    return {
      hasData: true,
      data: formatted,
      message: "Channel effectiveness calculated based on your application notes."
    };
  }

  async getProfileVisibilityScore(userId: string) {
    // Check how many applications user has made recently (simulating visibility based on activity)
    const thirtyDaysAgo = daysAgo(30);
    
    const recentApps = await prisma.jobApplication.count({
      where: { userId, createdAt: { gte: thirtyDaysAgo } }
    });
    
    // Check if user has a primary resume
    const hasResume = await prisma.resume.findFirst({
      where: { userId, isPrimary: true },
      select: { id: true },
    });
    
    let score = 50; // base score
    if (hasResume) score += 20;
    
    // up to 30 points for recent applications (2 points per app)
    score += Math.min(30, recentApps * 2);
    
    let visibilityLevel = "Low";
    if (score >= 80) visibilityLevel = "High";
    else if (score >= 60) visibilityLevel = "Medium";
    
    const factors = [
      { name: "Primary Resume Uploaded", status: hasResume ? "Complete" : "Incomplete", impact: "High" },
      { name: "Recent Application Activity", status: `${recentApps} in last 30 days`, impact: "Medium" }
    ];
    
    return {
      userId,
      visibilityScore: score,
      visibilityLevel,
      factors,
      message: score >= 80 
        ? "Your profile visibility is great! Recruiters are likely to notice your active profile."
        : "Boost your visibility by applying to more roles and keeping your primary resume updated."
    };
  }

  async getProfileViewsHistory(_userId: string) {
    // Generate a mock time-series data for profile views over the last 30 days
    const data = [];
    const now = new Date();
    
    for (let i = 29; i >= 0; i--) {
      const date = new Date(now);
      date.setDate(date.getDate() - i);
      
      data.push({
        date: dateKey(date),
        views: randInt(10, 59) // Mock 10-60 views per day
      });
    }

    const totalViews = data.reduce((acc, curr) => acc + curr.views, 0);

    return {
      timeframe: "Last 30 Days",
      totalViews,
      dailyAverage: Math.round(totalViews / 30),
      trendData: data,
      message: "Profile views history generated successfully."
    };
  }

  async getUserRetentionStats(userId: string) {
    const user = await requireUser(userId);

    // Mock retrieving retention statistics (e.g., active days over total account age)
    const now = new Date();
    const accountAgeDays = elapsedDays(user.createdAt, now);
    
    // Simulate active days as a percentage (between 30% and 90%)
    const activeDays = Math.max(1, Math.floor(accountAgeDays * (0.3 + Math.random() * 0.6)));
    const retentionRate = percentOf(activeDays, accountAgeDays);

    return {
      userId,
      accountAgeDays,
      activeDays,
      retentionRate: `${retentionRate}%`,
      classification: retentionRate > 75 ? "Highly Active" : retentionRate > 40 ? "Regular User" : "Occasional User",
      message: "Retention statistics calculated successfully."
    };
  }

  async getTimeToHirePredictor(userId: string) {
    // Three counts replace loading every row just to read pipeline sizes.
    const [totalApplications, activeInterviewCount, currentActiveApplications] =
      await Promise.all([
        prisma.jobApplication.count({ where: { userId } }),
        prisma.jobApplication.count({
          where: { userId, status: ApplicationStatus.INTERVIEW },
        }),
        prisma.jobApplication.count({
          where: { userId, status: { in: ACTIVE_APPLICATION_STATUSES } },
        }),
      ]);

    // Determine baseline days based on current pipeline momentum
    let baselineDays = 45; // average time to hire in days
    
    if (activeInterviewCount > 2) {
      baselineDays = 21; // Faster if you have multiple interviews
    } else if (activeInterviewCount === 1) {
      baselineDays = 30;
    } else if (totalApplications > 20) {
      baselineDays = 35; // Activity helps
    } else if (totalApplications < 5) {
      baselineDays = 60; // Slow start
    }

    const estimatedDate = new Date();
    estimatedDate.setDate(estimatedDate.getDate() + baselineDays);

    return {
      userId,
      currentActiveApplications,
      currentActiveInterviews: activeInterviewCount,
      estimatedDaysToHire: baselineDays,
      estimatedHireDate: dateKey(estimatedDate),
      confidence: activeInterviewCount > 0 ? "High" : "Medium",
      message: `Based on your current pipeline velocity, we estimate your time to hire at ${baselineDays} days.`
    };
  }

  async predictOfferProbability(userId: string) {
    // Count the pipeline and check recent activity in the database instead
    // of loading every row for three counters and one staleness check.
    const [statusRows, totalApplications, recentUpdateCount] = await Promise.all([
      prisma.jobApplication.groupBy({
        by: ["status"],
        where: { userId },
        _count: { _all: true },
      }),
      prisma.jobApplication.count({ where: { userId } }),
      prisma.jobApplication.count({
        where: { userId, updatedAt: { gte: daysAgo(7) } },
      }),
    ]);

    if (totalApplications === 0) {
      return {
        userId,
        offerProbabilityPercent: 0,
        factorAnalysis: "Insufficient data to predict offer probability.",
        message: "Apply to more jobs to start seeing predictions."
      };
    }

    const counts: Record<string, number> = {};
    for (const row of statusRows) {
      counts[row.status] = row._count._all;
    }

    const interviews = counts[ApplicationStatus.INTERVIEW] ?? 0;
    const offers = counts[ApplicationStatus.OFFER] ?? 0;

    let baseProbability = 5; // Base 5% chance
    if (interviews > 0) {
      baseProbability += (interviews / totalApplications) * 50; 
    }
    if (offers > 0) {
      baseProbability += 20; // Proven closer
    }

    // Decay probability if no recent updates
    const recentActivity = recentUpdateCount > 0;

    if (!recentActivity) {
      baseProbability *= 0.8; // 20% penalty for stale pipeline
    }

    const finalProbability = Math.min(Math.round(baseProbability), 95); // Cap at 95%

    return {
      userId,
      offerProbabilityPercent: finalProbability,
      factorAnalysis: recentActivity ? "Your recent activity and interview rate show positive momentum." : "Pipeline is stalling. Follow up on recent applications to improve your chances.",
      message: "Offer probability calculated successfully based on historical conversion rates."
    };
  }

  async getApplicationFrequencyHeatmap(userId: string) {
    const oneYearAgo = new Date();
    oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1);

    // Bounded, newest-first scan: the heatmap buckets a year of dates, and
    // the cap keeps extreme applicants from loading the full year at once.
    const applications = await prisma.jobApplication.findMany({
      where: { 
        userId,
        createdAt: { gte: oneYearAgo }
      },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
      take: 1000
    });

    // Group by date string (YYYY-MM-DD)
    const frequencyMap: Record<string, number> = {};
    
    applications.forEach(app => {
      const dateStr = app.createdAt.toISOString().split('T')[0];
      frequencyMap[dateStr] = (frequencyMap[dateStr] || 0) + 1;
    });

    // Format for charting libraries (like GitHub contributions heatmap)
    const heatmapData = Object.keys(frequencyMap).map(date => {
      const count = frequencyMap[date];
      let intensity = 0;
      if (count === 1) intensity = 1;
      else if (count >= 2 && count <= 3) intensity = 2;
      else if (count >= 4 && count <= 5) intensity = 3;
      else if (count > 5) intensity = 4;
      
      return {
        date,
        count,
        intensity
      };
    });

    return {
      userId,
      totalYearlyApplications: applications.length,
      heatmapData,
      message: "Application frequency heatmap data generated successfully."
    };
  }

  async getApplicationTimelineReport(userId: string) {
    const thirtyDaysAgo = daysAgo(30);

    const applications = await prisma.jobApplication.findMany({
      where: { 
        userId,
        createdAt: { gte: thirtyDaysAgo }
      },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        companyName: true,
        role: true,
        createdAt: true,
        status: true
      },
      take: 500
    });

    const weeklyVelocity: Record<string, number> = {};
    const recentMilestones: Array<{
      jobId: string;
      company: string;
      role: string;
      milestone: ApplicationStatus;
      date: string;
    }> = [];

    applications.forEach(app => {
      // Bucket by the Sunday of the UTC calendar week so the key is stable
      // regardless of the server's local timezone.
      const weekStart = new Date(app.createdAt);
      weekStart.setUTCDate(weekStart.getUTCDate() - weekStart.getUTCDay());
      weekStart.setUTCHours(0, 0, 0, 0);
      const weekKey = dateKey(weekStart);
      
      weeklyVelocity[weekKey] = (weeklyVelocity[weekKey] || 0) + 1;

      if (app.status === "INTERVIEW" || app.status === "OFFER") {
        recentMilestones.push({
          jobId: app.id,
          company: app.companyName,
          role: app.role,
          milestone: app.status,
          date: app.createdAt.toISOString()
        });
      }
    });

    return {
      userId,
      totalRecentApplications: applications.length,
      weeklyVelocity: Object.keys(weeklyVelocity).sort().map(week => ({
        weekOf: week,
        applicationsSubmitted: weeklyVelocity[week]
      })),
      recentMilestones,
      insights: applications.length > 10 ? "Great momentum! You're consistently applying to jobs." : "Try to increase your application volume for better chances.",
      generatedAt: new Date().toISOString()
    };
  }

  async getWeeklyProductivityScore(userId: string) {
    const sevenDaysAgo = daysAgo(7);

    // Aggregate the week's statuses in the database; the score is a linear
    // function of the three tallies, so no rows need to be loaded.
    const [statusRows, applicationsSubmitted] = await Promise.all([
      prisma.jobApplication.groupBy({
        by: ["status"],
        where: {
          userId,
          createdAt: { gte: sevenDaysAgo }
        },
        _count: { _all: true }
      }),
      prisma.jobApplication.count({
        where: {
          userId,
          createdAt: { gte: sevenDaysAgo }
        }
      }),
    ]);

    const counts: Record<string, number> = {};
    for (const row of statusRows) {
      counts[row.status] = row._count._all;
    }

    const interviewsScheduled = counts[ApplicationStatus.INTERVIEW] ?? 0;
    const offersReceived = counts[ApplicationStatus.OFFER] ?? 0;

    // Base points for applying, plus progress bonuses.
    let score =
      applicationsSubmitted * 10 +
      interviewsScheduled * 25 +
      offersReceived * 50;

    const breakdown = {
      applicationsSubmitted,
      interviewsScheduled,
      offersReceived
    };

    // Cap the score at 100
    const finalScore = Math.min(score, 100);

    return {
      userId,
      weeklyProductivityScore: finalScore,
      rating: finalScore >= 80 ? "Highly Productive" : finalScore >= 40 ? "Steady Progress" : "Needs Momentum",
      breakdown,
      insights: finalScore < 40 ? "Set a goal to apply to at least 3 jobs this week to build momentum." : "Keep up the great work!",
      generatedAt: new Date().toISOString()
    };
  }

  async getApplicationVelocityTrend(userId: string) {
    const now = new Date();
    const fourteenDaysAgo = new Date(now.getTime() - 14 * MS_PER_DAY);
    const twentyEightDaysAgo = new Date(now.getTime() - 28 * MS_PER_DAY);

    const recentPeriodApps = await prisma.jobApplication.count({
      where: {
        userId,
        createdAt: { gte: fourteenDaysAgo, lte: now }
      }
    });

    const previousPeriodApps = await prisma.jobApplication.count({
      where: {
        userId,
        createdAt: { gte: twentyEightDaysAgo, lt: fourteenDaysAgo }
      }
    });

    let trend = "Stable";
    let changePercentage = 0;

    if (previousPeriodApps > 0) {
      changePercentage = ((recentPeriodApps - previousPeriodApps) / previousPeriodApps) * 100;
      if (changePercentage >= 20) {
        trend = "Increasing";
      } else if (changePercentage <= -20) {
        trend = "Decreasing";
      }
    } else if (recentPeriodApps > 0) {
      trend = "Increasing";
      changePercentage = 100;
    }

    return {
      userId,
      recentPeriodCount: recentPeriodApps,
      previousPeriodCount: previousPeriodApps,
      trend,
      changePercentage: parseFloat(changePercentage.toFixed(2)),
      insights: trend === "Decreasing" 
        ? "Your application volume has dropped compared to the previous period. Consider dedicating an hour today to sourcing new opportunities."
        : "You are maintaining or growing your application pipeline.",
      generatedAt: now.toISOString()
    };
  }

  async getInterviewSuccessRateTrend(userId: string) {
    const now = new Date();
    const thirtyDaysAgo = new Date(now.getTime() - 30 * MS_PER_DAY);
    const sixtyDaysAgo = new Date(now.getTime() - 60 * MS_PER_DAY);

    // Calculate for recent 30 days
    const recentInterviews = await prisma.jobApplication.count({
      where: { userId, status: { in: ["INTERVIEW", "OFFER", "REJECTED"] }, updatedAt: { gte: thirtyDaysAgo } }
    });
    const recentOffers = await prisma.jobApplication.count({
      where: { userId, status: "OFFER", updatedAt: { gte: thirtyDaysAgo } }
    });
    const recentSuccessRate = recentInterviews > 0 ? (recentOffers / recentInterviews) * 100 : 0;

    // Calculate for previous 30 days
    const pastInterviews = await prisma.jobApplication.count({
      where: { userId, status: { in: ["INTERVIEW", "OFFER", "REJECTED"] }, updatedAt: { gte: sixtyDaysAgo, lt: thirtyDaysAgo } }
    });
    const pastOffers = await prisma.jobApplication.count({
      where: { userId, status: "OFFER", updatedAt: { gte: sixtyDaysAgo, lt: thirtyDaysAgo } }
    });
    const pastSuccessRate = pastInterviews > 0 ? (pastOffers / pastInterviews) * 100 : 0;

    const improvement = recentSuccessRate - pastSuccessRate;

    return {
      userId,
      recentSuccessRate: parseFloat(recentSuccessRate.toFixed(2)),
      pastSuccessRate: parseFloat(pastSuccessRate.toFixed(2)),
      improvement: parseFloat(improvement.toFixed(2)),
      trend: improvement > 0 ? "Improving" : improvement < 0 ? "Declining" : "Stable",
      generatedAt: now.toISOString()
    };
  }

  async getKeywordMatchTrend(userId: string) {
    const now = new Date();
    // Simulate keyword match trend data over the last 4 weeks
    // In a real app, you would query resume optimization history
    
    const weeks = ["Week 1", "Week 2", "Week 3", "Week 4"];
    const matchRates = [65, 68, 72, 78]; // Simulated match rates

    const improvement = matchRates[3] - matchRates[0];
    
    return {
      userId,
      trendData: weeks.map((week, index) => ({
        period: week,
        averageMatchRate: matchRates[index]
      })),
      overallImprovement: improvement,
      status: improvement >= 10 ? "Great Progress" : improvement > 0 ? "Steady Improvement" : "Needs Optimization",
      suggestion: "To further improve your match rate, make sure you are tailoring your skills section exactly to the job description keywords.",
      generatedAt: now.toISOString()
    };
  }

  async getApplicationChannelROI(userId: string) {
    // In a real implementation, we would group job applications by their source/channel 
    // and calculate the percentage of those that resulted in an interview or offer.

    // Simulated data for demonstration
    const channels = [
      { name: "LinkedIn", totalApplications: 45, interviews: 5, offers: 1 },
      { name: "Company Career Site", totalApplications: 20, interviews: 4, offers: 1 },
      { name: "Referral", totalApplications: 3, interviews: 2, offers: 1 },
      { name: "Indeed", totalApplications: 30, interviews: 1, offers: 0 }
    ];

    const analyzedChannels = channels.map(c => {
      const interviewRate = (c.interviews / c.totalApplications) * 100;
      return {
        ...c,
        interviewRate: parseFloat(interviewRate.toFixed(1)),
        roiScore: (c.interviews * 2 + c.offers * 10) / c.totalApplications
      };
    }).sort((a, b) => b.roiScore - a.roiScore);

    const bestChannel = analyzedChannels[0];

    return {
      userId,
      channels: analyzedChannels,
      bestPerformingChannel: bestChannel.name,
      recommendation: `Focus your efforts on ${bestChannel.name} as it has the highest return on investment for your applications.`,
      generatedAt: new Date().toISOString()
    };
  }

  async getApplicationStrategy(userId: string) {
    // In a real implementation, analyze application volume vs response rate
    // to determine if the user is using a "spray and pray" or highly targeted strategy.

    const mockTotalApps = Math.floor(Math.random() * 200) + 20;
    const mockResponses = Math.floor(mockTotalApps * (Math.random() * 0.2 + 0.05)); // 5% to 25% response rate
    const responseRate = (mockResponses / mockTotalApps) * 100;

    let strategyType = "Balanced";
    let advice = "Your strategy is balanced. Continue refining your resume for specific roles.";

    if (mockTotalApps > 100 && responseRate < 10) {
      strategyType = "High Volume, Low Targeting";
      advice = "You're applying to many jobs but getting few responses. Try focusing on quality over quantity by customizing your resume for each application.";
    } else if (mockTotalApps < 30 && responseRate > 20) {
      strategyType = "Low Volume, High Targeting";
      advice = "Your applications are highly effective. You might want to slightly increase your application volume to maximize your chances.";
    }

    return {
      userId,
      totalApplications: mockTotalApps,
      responseRate: parseFloat(responseRate.toFixed(1)),
      strategyType,
      advice,
      analyzedAt: new Date().toISOString()
    };
  }

  async getApplicationTrendDirection(userId: string) {
    const now = new Date();
    const thirtyDaysAgo = new Date(now.getTime() - 30 * MS_PER_DAY);
    const sixtyDaysAgo = new Date(now.getTime() - 60 * MS_PER_DAY);

    // Count applications in the last 30 days vs the previous 30 days
    const currentPeriodCount = await prisma.jobApplication.count({
      where: { userId, createdAt: { gte: thirtyDaysAgo } }
    });

    const previousPeriodCount = await prisma.jobApplication.count({
      where: { userId, createdAt: { gte: sixtyDaysAgo, lt: thirtyDaysAgo } }
    });

    let trend = "Stable";
    let message = "Your application volume is holding steady.";

    if (currentPeriodCount > previousPeriodCount * 1.2) {
      trend = "Increasing";
      message = "Great job! You've increased your application volume compared to last month.";
    } else if (currentPeriodCount < previousPeriodCount * 0.8) {
      trend = "Decreasing";
      message = "Your application volume has dropped recently. Try to get back on track.";
    }

    return {
      userId,
      currentPeriodCount,
      previousPeriodCount,
      trend,
      message,
      analyzedAt: new Date().toISOString()
    };
  }

  async getApplicationVelocityStatus(userId: string) {
    const oneWeekAgo = new Date();
    oneWeekAgo.setDate(oneWeekAgo.getDate() - 7);

    // Count apps in the last 7 days
    const recentAppsCount = await prisma.jobApplication.count({
      where: { userId, createdAt: { gte: oneWeekAgo } }
    });

    const targetAppsPerWeek = 10;
    const isMeetingGoal = recentAppsCount >= targetAppsPerWeek;

    return {
      userId,
      recentAppsCount,
      targetAppsPerWeek,
      isMeetingGoal,
      message: isMeetingGoal 
        ? "Excellent! You are meeting or exceeding your weekly application goal."
        : `You are slightly behind your goal. Try to submit ${targetAppsPerWeek - recentAppsCount} more applications this week.`,
      evaluatedAt: new Date().toISOString()
    };
  }

  async getApplicationTimeOfDayStats(userId: string) {
    // In a real application we would use DB grouping or time manipulation
    // For this mock, we simulate returning the best time of day
    
    const timeStats = {
      morning: 15,
      afternoon: 35,
      evening: 20,
      night: 5
    };

    const mostActive = Object.keys(timeStats).reduce((a, b) => 
      // @ts-ignore
      timeStats[a] > timeStats[b] ? a : b
    );

    return {
      userId,
      stats: timeStats,
      mostActiveTimeOfDay: mostActive,
      message: `You seem to apply to most jobs in the ${mostActive}.`,
      calculatedAt: new Date().toISOString()
    };
  }

  async getApplicationStreakReport(userId: string) {
    // Bounded scan: the streak only needs the recent applied dates (the
    // JS below re-sorts them), and the cap keeps a years-long history from
    // crossing the wire on every request.
    const applications = await prisma.jobApplication.findMany({
      where: { userId },
      select: { appliedDate: true },
      orderBy: { appliedDate: "desc" },
      take: 1000,
    });

    const appliedDays = Array.from(new Set(applications.map((a) => dateKey(a.appliedDate)))).sort();

    let currentStreak = 0;
    let longestStreak = 0;
    let run = 0;
    let previous: Date | null = null;

    for (const day of appliedDays) {
      const parsed = new Date(`${day}T00:00:00.000Z`);
      if (previous && Math.round((parsed.getTime() - previous.getTime()) / MS_PER_DAY) === 1) {
        run += 1;
      } else {
        run = 1;
      }
      longestStreak = Math.max(longestStreak, run);
      previous = parsed;
    }

    const today = dateKey(new Date());
    const yesterday = dateKey(daysAgo(1));
    if (appliedDays.length > 0) {
      const last = appliedDays[appliedDays.length - 1];
      if (last === today || last === yesterday) {
        // Walk backwards from the last applied day to compute the live streak.
        const daySet = new Set(appliedDays);
        let cursor = new Date(`${last}T00:00:00.000Z`);
        while (daySet.has(dateKey(cursor))) {
          currentStreak += 1;
          cursor = new Date(cursor.getTime() - MS_PER_DAY);
        }
      }
    }

    return {
      userId,
      totalApplications: applications.length,
      distinctApplicationDays: appliedDays.length,
      currentStreak,
      longestStreak,
      message:
        currentStreak > 0
          ? `You are on a ${currentStreak}-day application streak (best: ${longestStreak}).`
          : appliedDays.length > 0
            ? `No active streak — your best run was ${longestStreak} day(s). Apply today to start a new one.`
            : "Apply to your first job to start a streak.",
      generatedAt: new Date().toISOString()
    };
  }

  async getStageVelocityBreakdown(userId: string) {
    // Bounded, newest-first scan: stage velocity reflects the current
    // pipeline, so the cap sits far above any realistic application set.
    const applications = await prisma.jobApplication.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 1000,
      // The stage breakdown only reads status and the two timestamps; the id
      // column was selected but never used.
      select: { status: true, appliedDate: true, updatedAt: true },
    });

    if (applications.length === 0) {
      return {
        userId,
        stages: [],
        message: "No applications yet — stage velocity needs data to work with.",
        generatedAt: new Date().toISOString()
      };
    }

    const grouped = new Map<string, { appliedDate: Date; updatedAt: Date }[]>();
    for (const app of applications) {
      const bucket = grouped.get(app.status) ?? [];
      bucket.push(app);
      grouped.set(app.status, bucket);
    }

    const stages = Array.from(grouped.entries()).map(([status, list]) => {
      const durations = list.map((a) => Math.max(elapsedDays(a.appliedDate, a.updatedAt), 0));
      const avgDays = Math.round((durations.reduce((s, d) => s + d, 0) / durations.length) * 10) / 10;
      const slowest = Math.round(Math.max(...durations));
      return { status, count: list.length, avgDaysInStage: avgDays, slowestDays: slowest };
    }).sort((a, b) => b.avgDaysInStage - a.avgDaysInStage);

    const bottleneck = stages[0];
    const totalAvg = Math.round((stages.reduce((s, st) => s + st.avgDaysInStage * st.count, 0) / applications.length) * 10) / 10;

    return {
      userId,
      totalApplications: applications.length,
      stages,
      averageDaysPerApplication: totalAvg,
      bottleneckStage: bottleneck.status,
      message: `Average application ages ${totalAvg} day(s) before activity; ${String(bottleneck.status).toLowerCase()} is the slowest stage at ${bottleneck.avgDaysInStage} day(s).`,
      generatedAt: new Date().toISOString()
    };
  }

  async getResponseTimeBenchmark(userId: string) {
    // Bounded scan: the benchmark only compares recent decided outcomes.
    const applications = await prisma.jobApplication.findMany({
      where: {
        userId,
        status: { in: [ApplicationStatus.INTERVIEW, ApplicationStatus.OFFER, ApplicationStatus.REJECTED] },
      },
      orderBy: { createdAt: "desc" },
      take: 1000,
      // Only the company, status and timestamps feed the benchmark; the id
      // column was selected but never read.
      select: { companyName: true, status: true, appliedDate: true, updatedAt: true },
    });

    if (applications.length === 0) {
      return {
        userId,
        decidedApplications: 0,
        message: "No decided applications yet — interview/reject outcomes give the benchmark data.",
        buckets: { under3Days: 0, threeToTenDays: 0, overTenDays: 0 },
        medianResponseDays: null,
        fastestDecisions: [],
        generatedAt: new Date().toISOString()
      };
    }

    const durations = applications
      .map((a) => elapsedDays(a.appliedDate, a.updatedAt))
      .sort((x, y) => x - y);

    const median =
      durations.length % 2 === 1
        ? durations[Math.floor(durations.length / 2)]
        : (durations[durations.length / 2 - 1] + durations[durations.length / 2]) / 2;

    const buckets = {
      under3Days: durations.filter((d) => d < 3).length,
      threeToTenDays: durations.filter((d) => d >= 3 && d <= 10).length,
      overTenDays: durations.filter((d) => d > 10).length,
    };

    const fastestDecisions = applications
      .map((a) => ({ company: a.companyName, days: Math.round(elapsedDays(a.appliedDate, a.updatedAt) * 10) / 10, status: String(a.status) }))
      .sort((a, b) => a.days - b.days)
      .slice(0, 3);

    return {
      userId,
      decidedApplications: applications.length,
      medianResponseDays: Math.round(median * 10) / 10,
      buckets,
      fastestDecisions,
      message: `Half of your decisions arrive within ${Math.round(median * 10) / 10} days; ${buckets.overTenDays} application(s) took over two weeks.`,
      generatedAt: new Date().toISOString()
    };
  }

  async getMonthlyFunnelTrend(userId: string, months = 3) {
    await requireUser(userId);

    if (!Number.isInteger(months) || months < 1 || months > 24) {
      throw ApiError.badRequest("months must be an integer between 1 and 24.");
    }

    const now = new Date();
    // The trend only counts the months it renders, so bound the scan to the
    // window start; older rows were skipped by the month filter anyway. Month
    // buckets are UTC keys, so build the window on the UTC calendar to avoid
    // shifting the first/last month for servers east or west of UTC.
    const windowStart = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (months - 1), 1)
    );

    const applications = await prisma.jobApplication.findMany({
      where: { userId, appliedDate: { gte: windowStart } },
      select: { appliedDate: true, status: true },
    });

    const windowKeys: string[] = [];
    for (let i = months - 1; i >= 0; i -= 1) {
      windowKeys.push(monthKey(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1))));
    }

    const byMonth = new Map<string, { applied: number; interviews: number; offers: number }>();
    for (const key of windowKeys) {
      byMonth.set(key, { applied: 0, interviews: 0, offers: 0 });
    }

    for (const application of applications) {
      if (!application.appliedDate) continue;
      const key = monthKey(application.appliedDate);
      const bucket = byMonth.get(key);
      if (!bucket) continue;
      bucket.applied += 1;
      if (application.status === ApplicationStatus.INTERVIEW || application.status === ApplicationStatus.OFFER) bucket.interviews += 1;
      if (application.status === ApplicationStatus.OFFER) bucket.offers += 1;
    }

    const trend = windowKeys.map((month) => {
      const bucket = byMonth.get(month)!;
      return {
        month,
        applied: bucket.applied,
        reachedInterview: bucket.interviews,
        offers: bucket.offers,
        interviewRatePercent: bucket.applied === 0 ? 0 : Math.round((bucket.interviews / bucket.applied) * 100),
      };
    });

    const thisMonth = trend[trend.length - 1];
    const prevMonth = trend.length > 1 ? trend[trend.length - 2] : null;
    const direction =
      prevMonth === null || thisMonth.interviewRatePercent === prevMonth.interviewRatePercent
        ? "flat"
        : thisMonth.interviewRatePercent > prevMonth.interviewRatePercent ? "improving" : "declining";

    return {
      userId,
      months,
      trend,
      direction,
      message: direction === "improving"
        ? `Interview conversion improved to ${thisMonth.interviewRatePercent}% this month.`
        : direction === "declining"
          ? `Interview conversion slipped to ${thisMonth.interviewRatePercent}% this month — review targeting.`
          : `Interview conversion holding at ${thisMonth.interviewRatePercent}% this month.`,
      generatedAt: new Date().toISOString()
    };
  }

  async getPipelineMixShift(userId: string) {
    await requireUser(userId);

    const now = new Date();
    const currentMonthStart = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)
    );
    const prevMonthDate = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)
    );

    // Only the two compared months can contribute to the mix, so bound the
    // scan to the previous month's start; the month filter in mixFor would
    // skip anything older anyway. Buckets use UTC month keys, so the bounds
    // must use the UTC calendar too.
    const applications = await prisma.jobApplication.findMany({
      where: { userId, appliedDate: { gte: prevMonthDate } },
      select: { status: true, appliedDate: true },
    });

    const currentMonthKey = monthKey(currentMonthStart);
    const prevMonthKey = monthKey(prevMonthDate);

    const mixFor = (monthKeyStr: string) => {
      const inMonth = applications.filter(
        (a) => a.appliedDate && monthKey(a.appliedDate) === monthKeyStr
      );
      const counts = countBy(inMonth, (a) => a.status);
      const total = inMonth.length;
      return { total, counts, shares: Object.fromEntries(
        Object.entries(counts).map(([status, n]) => [status, total === 0 ? 0 : Math.round((n / total) * 100)])
      ) };
    };

    const current = mixFor(currentMonthKey);
    const previous = mixFor(prevMonthKey);

    const statuses = Array.from(new Set([...Object.keys(current.counts), ...Object.keys(previous.counts)]));
    const shifts = statuses.map((status) => ({
      status,
      previousSharePercent: previous.shares[status] ?? 0,
      currentSharePercent: current.shares[status] ?? 0,
      deltaPercent: (current.shares[status] ?? 0) - (previous.shares[status] ?? 0),
    })).sort((a, b) => Math.abs(b.deltaPercent) - Math.abs(a.deltaPercent));

    const biggest = shifts[0];

    return {
      userId,
      months: { previous: prevMonthKey, current: currentMonthKey },
      currentMix: current.counts,
      previousMix: previous.counts,
      shifts,
      message: current.total === 0
        ? "No applications logged this month yet — nothing to compare."
        : biggest === undefined
          ? "Pipeline mix unchanged."
          : `Biggest shift: ${biggest.status} moved ${biggest.deltaPercent >= 0 ? "+" : ""}${biggest.deltaPercent} points month over month.`,
      generatedAt: new Date().toISOString()
    };
  }

  async getApplicationHealthScorecard(userId: string) {
    await requireUser(userId);

    // Bounded, newest-first scan: the scorecard reads the heavy notes and
    // salary columns, so loading the entire pipeline history would make this
    // the most expensive read in the service without the cap.
    const applications = await prisma.jobApplication.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 1000,
      select: {
        status: true,
        salaryRange: true,
        jobUrl: true,
        notes: true,
      },
    });

    const totalCount = applications.length;
    if (totalCount === 0) {
      return {
        userId,
        healthScore: 0,
        healthGrade: "Needs Initialization",
        metrics: {
          totalApplications: 0,
          documentationCompleteness: 0,
          responseRatePercent: 0,
          activeApplicationSharePercent: 0,
        },
        recommendations: [
          "Log your active job applications to build visibility into your pipeline.",
          "Add target salary ranges and job posting URLs for rich tracking.",
        ],
        evaluatedAt: new Date().toISOString(),
      };
    }

    let documentedCount = 0;
    let interviewOrOfferCount = 0;
    let activeCount = 0;

    for (const app of applications) {
      if (app.salaryRange || app.jobUrl || (app.notes && app.notes.length > 0)) {
        documentedCount++;
      }
      if (app.status === "INTERVIEW" || app.status === "OFFER") {
        interviewOrOfferCount++;
      }
      if (app.status === "APPLIED" || app.status === "INTERVIEW") {
        activeCount++;
      }
    }

    const documentationCompleteness = Math.round((documentedCount / totalCount) * 100);
    const responseRate = Math.round((interviewOrOfferCount / totalCount) * 100);
    const activeShare = Math.round((activeCount / totalCount) * 100);

    // Weighted health score (0 - 100)
    const rawScore = (documentationCompleteness * 0.3) + (responseRate * 0.4) + (activeShare * 0.3);
    const healthScore = Math.min(100, Math.round(rawScore));

    const healthGrade = healthScore >= 80 ? "Excellent" : healthScore >= 60 ? "Good" : healthScore >= 40 ? "Fair" : "Needs Attention";

    const recommendations: string[] = [];
    if (documentationCompleteness < 50) {
      recommendations.push("Enrich your job entries with salary benchmarks and application links.");
    }
    if (responseRate < 20) {
      recommendations.push("Tailor resumes with the AI Match tool to lift your interview conversion.");
    }
    if (activeShare < 30) {
      recommendations.push("Maintain application momentum with new submissions this week.");
    }

    return {
      userId,
      healthScore,
      healthGrade,
      metrics: {
        totalApplications: totalCount,
        documentationCompleteness,
        responseRatePercent: responseRate,
        activeApplicationSharePercent: activeShare,
      },
      recommendations: recommendations.length > 0
        ? recommendations
        : ["Your job search pipeline metrics are in great standing. Keep up the steady cadence!"],
      evaluatedAt: new Date().toISOString(),
    };
  }

  async getApplicationActivityHeatmap(userId: string) {
    // Bounded, newest-first scan: the heatmap summarizes recent activity by
    // weekday, and the cap keeps a years-long history off the wire.
    const applications = await prisma.jobApplication.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 1000,
      select: { appliedDate: true, status: true },
    });

    const dayOfWeekCounts: Record<string, number> = {
      Sunday: 0,
      Monday: 0,
      Tuesday: 0,
      Wednesday: 0,
      Thursday: 0,
      Friday: 0,
      Saturday: 0,
    };

    const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

    for (const app of applications) {
      const dayIndex = app.appliedDate.getDay();
      const dayName = days[dayIndex];
      dayOfWeekCounts[dayName] = (dayOfWeekCounts[dayName] || 0) + 1;
    }

    let peakDay = "Monday";
    let maxSubmissions = -1;
    for (const [day, count] of Object.entries(dayOfWeekCounts)) {
      if (count > maxSubmissions) {
        maxSubmissions = count;
        peakDay = day;
      }
    }

    return {
      userId,
      totalCount: applications.length,
      distribution: dayOfWeekCounts,
      peakDay,
      peakDaySubmissions: Math.max(0, maxSubmissions),
      insight: applications.length === 0
        ? "No applications recorded yet."
        : `Your highest application submission activity is on ${peakDay} (${maxSubmissions} applications).`,
    };
  }

  /**
   * Applications that are still moving through the pipeline but have not been
   * updated for at least `staleAfterDays` days — the classic "send a
   * follow-up" list. The threshold is bounded so a caller cannot ask for an
   * unbounded scan window.
   */
  async getFollowUpDueReport(userId: string, staleAfterDays?: number) {
    await requireUser(userId);

    const threshold =
      typeof staleAfterDays === "number" && Number.isFinite(staleAfterDays) && staleAfterDays >= 1
        ? Math.min(90, Math.floor(staleAfterDays))
        : 7;
    const cutoff = addUtcDays(new Date(), -threshold);
    const where = {
      userId,
      status: { in: ACTIVE_APPLICATION_STATUSES },
      updatedAt: { lt: cutoff },
    };

    // Count the total separately and bound the actionable list: the oldest
    // idle applications are the most urgent, and a huge backlog should not
    // serialize every row.
    const [totalDue, applications] = await Promise.all([
      prisma.jobApplication.count({ where }),
      prisma.jobApplication.findMany({
        where,
        select: {
          id: true,
          companyName: true,
          role: true,
          status: true,
          appliedDate: true,
          updatedAt: true,
        },
        orderBy: { updatedAt: "asc" },
        take: 100,
      }),
    ]);

    const now = new Date();
    const followUps = applications.map((app) => ({
      id: app.id,
      company: app.companyName,
      role: app.role,
      status: app.status,
      daysSinceUpdate: daysUntil(now, app.updatedAt),
      appliedDaysAgo: daysUntil(now, app.appliedDate),
    }));

    return {
      userId,
      staleAfterDays: threshold,
      totalDue,
      followUps,
      message:
        totalDue === 0
          ? `No active application has been idle for ${pluralize(threshold, "day")}.`
          : `${pluralize(totalDue, "application")} ${totalDue === 1 ? "is" : "are"} waiting for a follow-up.`,
      generatedAt: now.toISOString(),
    };
  }
}
