import { AnalysisStatus, ApplicationStatus } from "@prisma/client";
import { startOfWeek } from "date-fns";
import prisma from "../config/prisma";
import { ApiError } from "../utils/ApiError";
import { countBy } from "../utils/collections";
import { MS_PER_DAY, dateKey, daysAgo, elapsedDays, hoursAgo } from "../utils/dates";
import { clampNumber, randInt } from "../utils/math";
import { requireUser } from "../utils/user";

/**
 * Provides data aggregation and statistical analysis for the user dashboard.
 */
export class DashboardService {
  /**
   * Counts consecutive active days ending today (or yesterday, granting a
   * one-day grace period so a streak is not zeroed before the user applies
   * today). Replaces the previous random mock streak with real data.
   */
  private computeCurrentStreak(activeDays: Set<string>): number {
    const cursor = new Date();
    if (!activeDays.has(dateKey(cursor))) {
      cursor.setDate(cursor.getDate() - 1);
    }
    let streak = 0;
    while (activeDays.has(dateKey(cursor))) {
      streak++;
      cursor.setDate(cursor.getDate() - 1);
    }
    return streak;
  }

  async getStats(userId: string) {
    // Calculate the threshold for recent activity (last 7 days and 30 days)
    const sevenDaysAgo = daysAgo(7);
    
    const thirtyDaysAgo = daysAgo(30);

    const [totalApplications, grouped, recentApplications, recentActivity, monthlyActivity, resumeCount, activeInterviews] =
      await Promise.all([
        prisma.jobApplication.count({ where: { userId } }),

        prisma.jobApplication.groupBy({
          by: ["status"],
          where: { userId },
          _count: { status: true },
        }),

        prisma.jobApplication.findMany({
          where: { userId },
          orderBy: { appliedDate: "desc" },
          take: 5,
          select: {
            id: true,
            companyName: true,
            role: true,
            status: true,
            appliedDate: true,
          },
        }),

        prisma.jobApplication.count({
          where: { userId, appliedDate: { gte: sevenDaysAgo } },
        }),
        
        prisma.jobApplication.count({
          where: { userId, appliedDate: { gte: thirtyDaysAgo } },
        }),

        prisma.resume.count({ where: { userId } }),

        prisma.jobApplication.count({
          where: { userId, status: ApplicationStatus.INTERVIEW },
        }),
      ]);

    const byStatus = grouped.map((g) => ({
      status: g.status,
      count: g._count.status,
    }));

    // Calculate ratio of active interviews to total applications
    const activeInterviewRate = totalApplications > 0 ? (activeInterviews / totalApplications) * 100 : 0;

    return {
      totalApplications,
      byStatus,
      recentApplications,
      recentActivity,
      monthlyActivity,
      resumeCount,
      activeInterviews,
      activeInterviewRate: parseFloat(activeInterviewRate.toFixed(1)),
    };
  }

  async getRecentActivityLogs(userId: string, limit: number = 10) {
    // Bound the limit even when callers bypass the request validator: negative
    // or non-finite values would otherwise reverse or break the query.
    const safeLimit = Number.isFinite(limit)
      ? Math.min(100, Math.max(1, Math.floor(limit)))
      : 10;
    // A simplified activity log based on job applications for now,
    // in a real app this might aggregate from multiple tables (interviews, resume analysis, etc.)
    const recentJobs = await prisma.jobApplication.findMany({
      where: { userId },
      orderBy: { updatedAt: "desc" },
      take: safeLimit,
      select: {
        id: true,
        companyName: true,
        role: true,
        status: true,
        updatedAt: true,
      },
    });

    return recentJobs.map(job => ({
      id: job.id,
      title: `Job Application: ${job.companyName}`,
      description: `Status updated to ${job.status} for ${job.role}`,
      timestamp: job.updatedAt,
      type: "JOB_UPDATE",
    }));
  }

  async getActionItems(userId: string) {
    const threeDaysAgo = daysAgo(3);

    const [jobsNeedingFollowUp, pendingAIAnalyses] = await Promise.all([
      prisma.jobApplication.findMany({
        where: { 
          userId, 
          status: ApplicationStatus.INTERVIEW, 
          updatedAt: { lte: threeDaysAgo }
        },
        select: { id: true, companyName: true, role: true },
        take: 5
      }),
      prisma.jobAnalysis.count({
        where: { userId, status: AnalysisStatus.PROCESSING }
      }),
    ]);

    return {
      jobsNeedingFollowUp,
      pendingAIAnalyses,
      suggestedAction: jobsNeedingFollowUp.length > 0 ? "Follow up on your recent interviews." : "Apply to some new jobs today!"
    };
  }

  async getDashboardSummary(userId: string) {
    const [totalJobs, interviews, offers] = await Promise.all([
      prisma.jobApplication.count({ where: { userId } }),
      prisma.jobApplication.count({ where: { userId, status: ApplicationStatus.INTERVIEW } }),
      prisma.jobApplication.count({ where: { userId, status: ApplicationStatus.OFFER } }),
    ]);

    let summaryText = "You're off to a great start. Keep applying!";
    if (offers > 0) {
      summaryText = `Congratulations! You have ${offers} offer(s) to review.`;
    } else if (interviews > 0) {
      summaryText = `You have ${interviews} interview(s) in progress. Prepare well!`;
    } else if (totalJobs > 10) {
      summaryText = "You've been applying consistently. The right opportunity is coming.";
    }

    return {
      totalJobs,
      interviews,
      offers,
      summaryText,
    };
  }

  async getDashboardAlerts(userId: string) {
    // Find jobs in INTERVIEW status that were recently updated
    const [upcomingInterviews, pendingOffers] = await Promise.all([
      prisma.jobApplication.findMany({
        where: {
          userId,
          status: ApplicationStatus.INTERVIEW,
          updatedAt: { gte: daysAgo(7) }
        },
        select: { companyName: true, role: true },
        take: 2
      }),
      prisma.jobApplication.count({
        where: { userId, status: ApplicationStatus.OFFER }
      }),
    ]);

    const alerts: Array<{ type: string; title: string; message: string }> = [];

    if (upcomingInterviews.length > 0) {
      upcomingInterviews.forEach(interview => {
        alerts.push({
          type: "URGENT",
          title: `Upcoming Interview: ${interview.companyName}`,
          message: `You have an active interview process for the ${interview.role} role. Make sure to prepare!`,
        });
      });
    }

    if (pendingOffers > 0) {
      alerts.push({
        type: "ACTION_REQUIRED",
        title: "Offers Awaiting Decision",
        message: `You have ${pendingOffers} offer(s) pending. Don't forget to respond to the recruiters.`,
      });
    }

    return alerts;
  }

  async getUpcomingEvents(userId: string) {
    const now = new Date();
    
    // In a real application, we'd query an Interview or Event table.
    // For now, we find jobs in INTERVIEW status that were recently updated
    // and mock upcoming event dates for them.
    const upcomingInterviews = await prisma.jobApplication.findMany({
      where: {
        userId,
        status: ApplicationStatus.INTERVIEW,
      },
      select: { id: true, companyName: true, role: true, updatedAt: true },
      orderBy: { updatedAt: "desc" },
      take: 3
    });

    const events = upcomingInterviews.map((interview, index) => {
      // Mock event dates based on the index to stagger them in the next few days
      const eventDate = new Date(now.getTime() + (index + 1) * 2 * MS_PER_DAY);
      
      return {
        id: `evt_${interview.id}`,
        jobId: interview.id,
        title: `Interview with ${interview.companyName}`,
        description: `${interview.role} - Technical Round`,
        date: eventDate,
        type: 'INTERVIEW' as const
      };
    });

    return {
      totalEvents: events.length,
      events
    };
  }

  async getDailyGoals(userId: string) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const applicationsToday = await prisma.jobApplication.count({
      where: {
        userId,
        appliedDate: { gte: today },
      },
    });

    const mockInterviewsCompletedToday = 0; // In reality, calculate from interview results

    const goals = [
      {
        id: "goal_1",
        title: "Apply to 3 jobs",
        current: applicationsToday,
        target: 3,
        isCompleted: applicationsToday >= 3,
        type: "APPLICATION"
      },
      {
        id: "goal_2",
        title: "Complete 1 mock interview",
        current: mockInterviewsCompletedToday,
        target: 1,
        isCompleted: mockInterviewsCompletedToday >= 1,
        type: "PRACTICE"
      }
    ];

    const progress = clampNumber(Math.round(((applicationsToday / 3) * 50) + ((mockInterviewsCompletedToday / 1) * 50)), 0, 100);

    return {
      date: new Date().toISOString(),
      overallProgress: progress,
      goals
    };
  }

  async getRecommendedJobs(userId: string) {
    // Mock recommendations based on user's active applications
    const applications = await prisma.jobApplication.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      select: { role: true },
      take: 5
    });

    const defaultRoles = ["Software Engineer", "Full Stack Developer", "Frontend Engineer"];
    const preferredRoles = applications.length > 0 
      ? applications.map(app => app.role) 
      : defaultRoles;

    const baseRole = preferredRoles[0] || "Software Engineer";

    const recommendations = [
      {
        id: "rec_1",
        title: `Senior ${baseRole}`,
        company: "TechNova Inc.",
        location: "Remote",
        matchScore: 92,
        salary: "$130k - $160k",
        postedAt: hoursAgo(2) // 2 hours ago
      },
      {
        id: "rec_2",
        title: baseRole,
        company: "Global Systems Ltd",
        location: "New York, NY (Hybrid)",
        matchScore: 88,
        salary: "$110k - $140k",
        postedAt: daysAgo(1) // 1 day ago
      },
      {
        id: "rec_3",
        title: `Lead ${baseRole}`,
        company: "Innovate AI",
        location: "San Francisco, CA",
        matchScore: 85,
        salary: "$150k - $190k",
        postedAt: hoursAgo(48) // 2 days ago
      }
    ];

    return recommendations;
  }

  async getWeeklySnapshot(userId: string) {
    const oneWeekAgo = daysAgo(7);
    const twoWeeksAgo = daysAgo(14);

    // Aggregate in the database: groupBy yields one row per status instead of
    // loading every application row for the week, and the top company is a
    // single ordered lookup (the previous unordered first row was
    // nondeterministic).
    const [thisWeekByStatus, lastWeekCount, topThisWeek] = await Promise.all([
      prisma.jobApplication.groupBy({
        by: ["status"],
        where: {
          userId,
          createdAt: { gte: oneWeekAgo }
        },
        _count: { _all: true }
      }),
      prisma.jobApplication.count({
        where: {
          userId,
          createdAt: { gte: twoWeeksAgo, lt: oneWeekAgo }
        }
      }),
      prisma.jobApplication.findFirst({
        where: {
          userId,
          createdAt: { gte: oneWeekAgo }
        },
        orderBy: { createdAt: "desc" },
        select: { companyName: true }
      }),
    ]);

    const thisWeekCount = thisWeekByStatus.reduce((sum, row) => sum + row._count._all, 0);
    const statusCount = (status: ApplicationStatus): number =>
      thisWeekByStatus.find((row) => row.status === status)?._count._all ?? 0;
    const changePercentage = lastWeekCount > 0
      ? Math.round(((thisWeekCount - lastWeekCount) / lastWeekCount) * 100)
      : thisWeekCount > 0
        ? 100
        : 0;

    return {
      timeframe: "Last 7 days",
      applicationsSubmitted: thisWeekCount,
      comparisonToLastWeek: `${changePercentage > 0 ? '+' : ''}${changePercentage}%`,
      interviewsScheduled: statusCount(ApplicationStatus.INTERVIEW),
      offersReceived: statusCount(ApplicationStatus.OFFER),
      topCompanyThisWeek: topThisWeek?.companyName ?? "None yet"
    };
  }

  async getTopSkillsTrending(userId: string) {
    const recentJobs = await prisma.jobApplication.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 15,
      select: { role: true, companyName: true }
    });

    if (recentJobs.length === 0) {
      return {
        // Keep the response shape identical to the populated branch so
        // clients never have to special-case the empty state.
        basedOnRole: null,
        message: "Apply to jobs to see trending skills in your target roles.",
        trending: [] as { skill: string; trend: string; priority: string }[],
      };
    }

    const primaryRoleUpper = recentJobs[0].role.toUpperCase();
    let mockSkills = [
      { skill: "Communication", trend: "+5%", priority: "High" },
      { skill: "Project Management", trend: "+2%", priority: "Medium" }
    ];

    if (primaryRoleUpper.includes("ENGINEER") || primaryRoleUpper.includes("DEVELOPER")) {
      mockSkills = [
        { skill: "TypeScript", trend: "+12%", priority: "High" },
        { skill: "React", trend: "+8%", priority: "High" },
        { skill: "GraphQL", trend: "+4%", priority: "Medium" },
        { skill: "Docker", trend: "+6%", priority: "High" }
      ];
    } else if (primaryRoleUpper.includes("DATA")) {
      mockSkills = [
        { skill: "Python", trend: "+15%", priority: "High" },
        { skill: "SQL", trend: "+10%", priority: "High" },
        { skill: "Airflow", trend: "+7%", priority: "Medium" }
      ];
    }

    return {
      basedOnRole: recentJobs[0].role,
      trending: mockSkills,
      // Keep the response shape identical to the empty branch so clients
      // never have to special-case the populated state.
      message: `Trending skills for ${recentJobs[0].role} roles.`,
    };
  }

  async getGamificationScore(userId: string) {
    // Calculate a simple engagement score based on their data
    const [totalApplications, resumeCount, activeInterviews] = await Promise.all([
      prisma.jobApplication.count({ where: { userId } }),
      prisma.resume.count({ where: { userId } }),
      prisma.jobApplication.count({ where: { userId, status: ApplicationStatus.INTERVIEW } }),
    ]);

    let score = 0;
    
    // Base score for having a resume
    if (resumeCount > 0) score += 20;
    if (resumeCount > 1) score += 10;
    
    // Score for applications
    score += Math.min(50, totalApplications * 2); // max 50 points
    
    // Score for interviews
    score += Math.min(20, activeInterviews * 5); // max 20 points
    
    let level = "Beginner";
    if (score >= 80) level = "Expert";
    else if (score >= 50) level = "Intermediate";
    
    // Ordered so the resume prompt wins for a brand-new account: the old
    // shape let the final else swallow it, telling a user with no resume at
    // all to "keep up the great momentum".
    let nextMilestone = "Keep up the great momentum!";
    if (resumeCount === 0) {
      nextMilestone = "Add a resume to earn points!";
    } else if (totalApplications < 10) {
      nextMilestone = "Apply to 10 jobs to reach the next level.";
    } else if (activeInterviews === 0) {
      nextMilestone = "Secure an interview to boost your score.";
    }

    return {
      score,
      maxScore: 100,
      level,
      totalApplications,
      resumeCount,
      activeInterviews,
      nextMilestone
    };
  }

  async getBurnoutPredictor(userId: string) {
    // Determine burnout risk by analyzing application velocity over the past 4 weeks
    const fourWeeksAgo = daysAgo(28);

    // Bounded scan: the risk thresholds (40/60 applications) are far below the
    // cap, so a heavy user never loads an unbounded row set for a 4-week ratio.
    const applications = await prisma.jobApplication.findMany({
      where: {
        userId,
        createdAt: { gte: fourWeeksAgo },
      },
      select: { createdAt: true },
      orderBy: { createdAt: "asc" },
      take: 500
    });

    // Check for clustering (doing too much in too few days) vs sustained pace
    const appsPerDay = countBy(applications, (app) => dateKey(app.createdAt));

    const daysActive = Object.keys(appsPerDay).length;
    let maxAppsInOneDay = 0;
    Object.values(appsPerDay).forEach(count => {
      if (count > maxAppsInOneDay) maxAppsInOneDay = count;
    });

    if (applications.length < 5) {
      return {
        riskLevel: "Low",
        score: 10,
        // Keep the response shape identical to the full-analysis branch so
        // clients never have to special-case the light-load state.
        metrics: {
          totalLast4Weeks: applications.length,
          activeDaysLast4Weeks: daysActive,
          maxAppsInOneDay
        },
        message: "You have a light application load. No signs of burnout.",
        recommendation: "If you have the capacity, try setting a goal to apply to 2-3 jobs a week."
      };
    }

    let score = 0;
    
    // High volume + few days active = high risk (binge applying)
    if (applications.length > 40 && daysActive < 10) {
      score += 50;
    }
    
    // Huge spikes in single days
    if (maxAppsInOneDay > 15) {
      score += 30;
    }
    
    // Overall volume
    if (applications.length > 60) {
      score += 20;
    }

    let riskLevel = "Low";
    let message = "Your application pace looks sustainable.";
    let recommendation = "Keep up the consistent effort without overworking yourself.";

    if (score >= 70) {
      riskLevel = "High";
      message = "You are applying at a very intense pace with large spikes in activity.";
      recommendation = "Take a break! Set a hard limit of 3 high-quality applications per day.";
    } else if (score >= 40) {
      riskLevel = "Medium";
      message = "You're showing signs of \"binge applying.\"";
      recommendation = "Try to spread your applications out over the week rather than doing them all in one day.";
    }

    return {
      riskLevel,
      score,
      metrics: {
        totalLast4Weeks: applications.length,
        activeDaysLast4Weeks: daysActive,
        maxAppsInOneDay
      },
      message,
      recommendation
    };
  }

  async getMorningBriefing(userId: string) {
    const today = dateKey(new Date());
    
    // Urgent follow-ups (e.g., jobs in INTERVIEW state for more than a few days)
    const urgentFollowUps = await prisma.jobApplication.findMany({
      where: {
        userId,
        status: ApplicationStatus.INTERVIEW,
        updatedAt: { lte: daysAgo(3) }
      },
      select: { companyName: true, role: true },
      take: 3
    });

    const quotes = [
      "The expert in anything was once a beginner. — Helen Hayes",
      "Opportunities don't happen, you create them. — Chris Grosser",
      "It does not matter how slowly you go as long as you do not stop. — Confucius",
      "Success is not final, failure is not fatal: it is the courage to continue that counts. — Winston Churchill",
      "Believe you can and you're halfway there. — Theodore Roosevelt"
    ];

    const randomQuote = quotes[randInt(0, quotes.length - 1)];

    return {
      date: today,
      greeting: "Good morning! Here's your daily briefing.",
      quoteOfTheDay: randomQuote,
      topPriority: urgentFollowUps.length > 0 
        ? `Follow up with ${urgentFollowUps[0].companyName} regarding the ${urgentFollowUps[0].role} role.`
        : "Apply to at least one new role that excites you.",
      urgentTasks: urgentFollowUps.map(f => `Pending interview response from ${f.companyName}`),
    };
  }

  async getConsistencyTracker(userId: string) {
    const thirtyDaysAgo = daysAgo(30);

    // Bounded scan: streak and consistency math only needs the 30-day window,
    // and the cap keeps multi-year histories from loading every row.
    const applications = await prisma.jobApplication.findMany({
      where: {
        userId,
        createdAt: { gte: thirtyDaysAgo }
      },
      select: { createdAt: true },
      orderBy: { createdAt: "desc" },
      take: 500
    });

    const activeDays = new Set(applications.map(app => dateKey(app.createdAt)));

    // Real streak computed from actual application days.
    const currentStreak = this.computeCurrentStreak(activeDays);

    const consistencyScore = clampNumber(Math.round((activeDays.size / 30) * 100), 0, 100);

    let message = "Keep it up! Consistent applying yields the best results.";
    if (consistencyScore > 50) message = "You're extremely consistent! Great job.";
    else if (consistencyScore < 15) message = "Try to set aside 15 minutes a day to apply consistently.";

    return {
      activeDaysLast30: activeDays.size,
      consistencyScore,
      currentStreak,
      message
    };
  }

  async generateWeeklyReport(userId: string) {
    const oneWeekAgo = daysAgo(7);

    const [applicationsSent, topCompanies, interviewsThisWeek, rejectionsThisWeek, activeJobsInPipeline] =
      await Promise.all([
        // Count the weekly total in the database and fetch only the three
        // companies the report body needs, instead of loading every row.
        prisma.jobApplication.count({
          where: {
            userId,
            createdAt: { gte: oneWeekAgo }
          }
        }),
        prisma.jobApplication.findMany({
          where: {
            userId,
            createdAt: { gte: oneWeekAgo }
          },
          select: { companyName: true },
          orderBy: { createdAt: "desc" },
          take: 3
        }),
        prisma.jobApplication.count({
          where: {
            userId,
            status: ApplicationStatus.INTERVIEW,
            updatedAt: { gte: oneWeekAgo }
          }
        }),
        prisma.jobApplication.count({
          where: {
            userId,
            status: ApplicationStatus.REJECTED,
            updatedAt: { gte: oneWeekAgo }
          }
        }),
        prisma.jobApplication.count({
          where: { userId, status: { notIn: [ApplicationStatus.SAVED, ApplicationStatus.REJECTED, ApplicationStatus.WITHDRAWN] } }
        }),
      ]);

    // Mocking an AI encouraging message
    let encouragement = "";
    if (applicationsSent > 5) {
      encouragement = "Incredible momentum! You're putting yourself out there and the numbers prove it.";
    } else if (interviewsThisWeek > 0) {
      encouragement = "You scored an interview this week! Time to start prepping.";
    } else {
      encouragement = "Every week is a new opportunity. Keep refining your resume and keep pushing!";
    }

    return {
      userId,
      reportPeriod: "Last 7 Days",
      metrics: {
        applicationsSent,
        interviewsSecured: interviewsThisWeek,
        rejections: rejectionsThisWeek,
        activeJobsInPipeline
      },
      topCompaniesApplied: topCompanies.map(app => app.companyName),
      encouragementMessage: encouragement,
      generatedAt: new Date().toISOString()
    };
  }

  async updateNotificationPreferences(userId: string, preferences: { emailWeeklyReport?: boolean, pushDailyGoals?: boolean }) {
    // In a real database, we would have a NotificationPreferences table or JSON column on User.
    // For this mock, we validate the input and return a success response simulating an update.
    const flags = [preferences.emailWeeklyReport, preferences.pushDailyGoals];
    const hasInvalidFlag = flags.some(
      (value) => value !== undefined && typeof value !== "boolean",
    );
    if (hasInvalidFlag) {
      throw ApiError.badRequest("Preference flags must be boolean values.");
    }
    if (!flags.some((value) => typeof value === "boolean")) {
      throw ApiError.badRequest("At least one valid preference flag must be provided.");
    }

    return {
      userId,
      preferencesUpdated: {
        emailWeeklyReport: preferences.emailWeeklyReport ?? true,
        pushDailyGoals: preferences.pushDailyGoals ?? true
      },
      updatedAt: new Date().toISOString(),
      message: "Notification preferences updated successfully."
    };
  }

  async snoozeNotifications(userId: string, snoozeDays: number) {
    if (!Number.isInteger(snoozeDays) || snoozeDays < 1 || snoozeDays > 365) {
      throw ApiError.badRequest(
        "Must provide a whole number of days to snooze between 1 and 365"
      );
    }

    // In a real application we would update a user settings record.
    // We will mock this logic and return the simulated update.

    const resumeDate = new Date();
    resumeDate.setDate(resumeDate.getDate() + snoozeDays);

    return {
      userId,
      snoozed: true,
      snoozeDays,
      resumeNotificationsAt: resumeDate.toISOString(),
      message: `All dashboard notifications are paused until ${resumeDate.toLocaleDateString()}`
    };
  }

  async dismissAlert(userId: string, alertId: string) {
    if (typeof alertId !== "string" || alertId.trim().length === 0) {
      throw ApiError.badRequest("Alert ID is required to dismiss.");
    }
    
    // In a real application, we would update a user_alerts or dashboard_state table
    // For this mock implementation, we just return a success state to signify it was dismissed
    
    return {
      userId,
      alertId,
      dismissedAt: new Date().toISOString(),
      message: `Alert ${alertId} successfully dismissed.`
    };
  }

  async pinAlert(userId: string, alertId: string) {
    if (typeof alertId !== "string" || alertId.trim().length === 0) {
      throw ApiError.badRequest("Alert ID is required to pin.");
    }
    
    // In a real database we would update an `isPinned` column in an Alerts table.
    // We mock this action since we don't have a dedicated Alerts table right now.
    
    return {
      userId,
      alertId,
      isPinned: true,
      pinnedAt: new Date().toISOString(),
      message: `Alert ${alertId} has been pinned to the top of your dashboard.`
    };
  }

  async dismissAllAlerts(userId: string) {
    await requireUser(userId);

    // In a real database we would update an Alert table.
    // Since alerts are dynamically generated here, we can mock dismissing them
    // by storing a "lastDismissedAll" timestamp on the user's profile/preferences.
    // For this mock, we just return a success result.
    
    return {
      userId,
      clearedAt: new Date().toISOString(),
      message: "All non-critical alerts have been dismissed."
    };
  }

  async clearAllActionItems(userId: string) {
    // In a real application we would have a table to track which action items were dismissed.
    // For now, since action items are derived from jobs needing follow-up, 
    // we can simulate clearing them by adding a timestamp to the user preferences.
    await requireUser(userId);

    return {
      userId,
      clearedAt: new Date().toISOString(),
      message: "All pending action items have been marked as complete/cleared."
    };
  }

  async updateWidgetPreferences(userId: string, preferences: { showBurnout?: boolean, showGamification?: boolean, showConsistency?: boolean }) {
    const flags = [
      preferences.showBurnout,
      preferences.showGamification,
      preferences.showConsistency,
    ];
    if (flags.some((value) => value !== undefined && typeof value !== "boolean")) {
      throw ApiError.badRequest("Widget preference flags must be boolean values.");
    }
    if (!flags.some((value) => typeof value === "boolean")) {
      throw ApiError.badRequest("At least one valid widget preference flag must be provided.");
    }

    return {
      userId,
      widgetPreferences: {
        showBurnout: preferences.showBurnout ?? true,
        showGamification: preferences.showGamification ?? true,
        showConsistency: preferences.showConsistency ?? true
      },
      updatedAt: new Date().toISOString(),
      message: "Dashboard widget preferences updated successfully."
    };
  }

  async getGoalStreaks(userId: string) {
    const thirtyDaysAgo = daysAgo(30);

    // Bounded scan: streak math only needs the 30-day window.
    const applications = await prisma.jobApplication.findMany({
      where: {
        userId,
        createdAt: { gte: thirtyDaysAgo }
      },
      select: { createdAt: true },
      orderBy: { createdAt: "desc" },
      take: 500
    });

    const activeDays = new Set(applications.map(app => dateKey(app.createdAt)));

    const currentStreak = this.computeCurrentStreak(activeDays);

    // Longest run of consecutive active days inside the 30-day window.
    let longestStreak = 0;
    let run = 0;
    for (let i = 29; i >= 0; i--) {
      if (activeDays.has(dateKey(daysAgo(i)))) {
        run++;
        longestStreak = Math.max(longestStreak, run);
      } else {
        run = 0;
      }
    }

    return {
      userId,
      currentStreakDays: currentStreak,
      longestStreakDays: Math.max(longestStreak, currentStreak),
      totalGoalDaysMet: activeDays.size,
      message: currentStreak > 0 ? `You are on a ${currentStreak}-day streak!` : "Start applying today to build your streak!"
    };
  }

  async getCareerMilestones(userId: string) {
    const [totalApplications, totalInterviews, totalOffers] = await Promise.all([
      prisma.jobApplication.count({ where: { userId } }),
      prisma.jobApplication.count({ where: { userId, status: ApplicationStatus.INTERVIEW } }),
      prisma.jobApplication.count({ where: { userId, status: ApplicationStatus.OFFER } })
    ]);

    const milestones = [
      {
        id: "m_apps_10",
        title: "Getting Started",
        description: "Sent your first 10 applications",
        achieved: totalApplications >= 10,
        icon: "🚀"
      },
      {
        id: "m_apps_50",
        title: "Job Hunter",
        description: "Sent 50 applications",
        achieved: totalApplications >= 50,
        icon: "🎯"
      },
      {
        id: "m_int_1",
        title: "Foot in the Door",
        description: "Landed your first interview",
        achieved: totalInterviews >= 1,
        icon: "🤝"
      },
      {
        id: "m_int_5",
        title: "In Demand",
        description: "Landed 5 interviews",
        achieved: totalInterviews >= 5,
        icon: "🌟"
      },
      {
        id: "m_off_1",
        title: "The Big Win",
        description: "Received your first job offer",
        achieved: totalOffers >= 1,
        icon: "🎉"
      }
    ];

    const achievedCount = milestones.filter(m => m.achieved).length;

    return {
      userId,
      totalMilestones: milestones.length,
      achievedCount,
      progress: Math.round((achievedCount / milestones.length) * 100),
      milestones
    };
  }

  async getApplicationFlowFunnel(userId: string) {
    // Aggregate per status in the database instead of pulling every row just
    // to reduce three counters.
    const statusRows = await prisma.jobApplication.groupBy({
      by: ["status"],
      where: { userId },
      _count: { _all: true }
    });

    const counts: Record<string, number> = {};
    for (const row of statusRows) {
      counts[row.status] = row._count._all;
    }

    const totalApplications = statusRows.reduce((sum, row) => sum + row._count._all, 0);

    if (totalApplications === 0) {
      return {
        hasData: false,
        message: "No applications found to construct a funnel.",
        funnel: []
      };
    }

    const applied = totalApplications - (counts[ApplicationStatus.SAVED] ?? 0);
    const interviews =
      (counts[ApplicationStatus.INTERVIEW] ?? 0) + (counts[ApplicationStatus.OFFER] ?? 0);
    const offers = counts[ApplicationStatus.OFFER] ?? 0;

    const funnel = [
      { stage: "Applied", count: applied, conversionRate: "100%" },
      { stage: "Interviewing", count: interviews, conversionRate: applied > 0 ? `${Math.round((interviews / applied) * 100)}%` : "0%" },
      { stage: "Offers", count: offers, conversionRate: interviews > 0 ? `${Math.round((offers / interviews) * 100)}%` : "0%" }
    ];

    return {
      hasData: true,
      totalApplications,
      funnel,
      message: "Application flow funnel generated successfully."
    };
  }

  async getUpcomingDeadlines(userId: string) {
    const now = new Date();
    
    // In a real app we'd have a specific Deadline table or date fields on JobApplication
    // For now we'll mock by finding recently updated jobs in APPLIED/INTERVIEW status
    const recentJobs = await prisma.jobApplication.findMany({
      where: {
        userId,
        status: { in: [ApplicationStatus.APPLIED, ApplicationStatus.INTERVIEW] },
      },
      select: { id: true, companyName: true, role: true, status: true },
      orderBy: { updatedAt: "desc" },
      take: 5
    });

    const deadlines = recentJobs.map((job, index) => {
      const deadlineDate = new Date(now.getTime() + (index + 1) * MS_PER_DAY);
      let task = "Submit take-home assignment";
      if (job.status === ApplicationStatus.APPLIED) task = "Follow up on application";
      
      return {
        jobId: job.id,
        company: job.companyName,
        role: job.role,
        task,
        deadlineDate,
        urgency: index === 0 ? "High" : "Medium"
      };
    });

    return {
      totalDeadlines: deadlines.length,
      deadlines,
      message: deadlines.length > 0 
        ? "You have some upcoming deadlines to keep track of." 
        : "No immediate deadlines! Great job staying on top of things."
    };
  }

  async getApplicationSuggestions(userId: string) {
    // Generate mock application suggestions based on previous rejections or saved jobs
    const recentJobs = await prisma.jobApplication.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 5
    });
    
    let baseRole = "Software Engineer";
    if (recentJobs.length > 0) {
      baseRole = recentJobs[0].role;
    }

    const suggestions = [
      {
        id: "sug_1",
        title: `Senior ${baseRole}`,
        company: "InnovateTech",
        matchReason: "Your experience closely matches their tech stack requirements.",
        actionRequired: "Tailor your resume for leadership before applying.",
        salaryPotential: "High"
      },
      {
        id: "sug_2",
        title: baseRole,
        company: "Global Solutions",
        matchReason: "They recently opened 5 new positions in this role.",
        actionRequired: "Apply quickly to be among the first applicants.",
        salaryPotential: "Medium"
      }
    ];

    return {
      userId,
      generatedAt: new Date().toISOString(),
      suggestionsCount: suggestions.length,
      suggestions,
      message: "Here are some targeted application suggestions for you."
    };
  }

  async getWeeklyPerformance(userId: string) {
    const oneWeekAgo = daysAgo(7);

    // One groupBy row per status replaces loading every application row for
    // the week just to tally three numbers.
    const statusRows = await prisma.jobApplication.groupBy({
      by: ["status"],
      where: {
        userId,
        createdAt: { gte: oneWeekAgo }
      },
      _count: { _all: true }
    });

    const counts: Record<string, number> = {};
    for (const row of statusRows) {
      counts[row.status] = row._count._all;
    }

    const applicationsSubmitted = statusRows.reduce((sum, row) => sum + row._count._all, 0);
    const interviewsSecured = counts[ApplicationStatus.INTERVIEW] ?? 0;
    const offersReceived = counts[ApplicationStatus.OFFER] ?? 0;

    const performanceScore = clampNumber((applicationsSubmitted * 2) + (interviewsSecured * 10) + (offersReceived * 20), 0, 100);

    let feedback = "Good effort this week!";
    if (performanceScore > 80) feedback = "Outstanding performance! You are highly active.";
    else if (performanceScore < 20) feedback = "Consider increasing your application volume next week.";

    return {
      timeframe: "Last 7 Days",
      metrics: {
        applicationsSubmitted,
        interviewsSecured,
        offersReceived,
      },
      performanceScore,
      feedback,
      message: "Weekly performance fetched successfully."
    };
  }

  async getInterviewPrepGuide(userId: string) {
    const upcomingInterviews = await prisma.jobApplication.findMany({
      where: {
        userId,
        status: ApplicationStatus.INTERVIEW
      },
      select: { companyName: true, role: true },
      orderBy: { updatedAt: "desc" },
      take: 1
    });

    if (upcomingInterviews.length === 0) {
      return {
        hasUpcomingInterviews: false,
        message: "You don't have any upcoming interviews right now. Keep applying!",
        guide: null
      };
    }

    const { companyName, role } = upcomingInterviews[0];

    // Generate a mock prep guide tailored to the role
    const guide = {
      company: companyName,
      role: role,
      recommendedTopics: ["System Design", "Behavioral (STAR Method)", "Data Structures"],
      commonQuestions: [
        `Why do you want to work at ${companyName}?`,
        `Describe a time you had a conflict with a teammate while working as a ${role}.`,
        "How do you handle tight deadlines?"
      ],
      checklist: [
        "Research the company's recent news",
        "Prepare 3 questions to ask the interviewer",
        "Test your audio and video setup"
      ]
    };

    return {
      hasUpcomingInterviews: true,
      guide,
      message: `Prep guide generated for your upcoming interview at ${companyName}.`
    };
  }

  async getSkillGapAnalysis(userId: string) {
    const jobs = await prisma.jobApplication.findMany({
      where: { userId },
      select: { role: true },
      take: 20
    });

    if (jobs.length === 0) {
      return {
        missingSkills: [],
        recommendations: [],
        message: "No applications found to analyze skill gaps."
      };
    }

    // Mock analysis of common skills missing based on applied roles
    const hasEngineeringRoles = jobs.some(j => (j.role || "").toLowerCase().includes("engineer") || (j.role || "").toLowerCase().includes("developer"));
    const hasManagerRoles = jobs.some(j => (j.role || "").toLowerCase().includes("manager"));

    const missingSkills = [];
    const recommendations = [];

    if (hasEngineeringRoles) {
      missingSkills.push({ skill: "Docker / Kubernetes", frequency: "High" });
      missingSkills.push({ skill: "GraphQL", frequency: "Medium" });
      recommendations.push("Consider taking a short course on containerization.");
    }
    
    if (hasManagerRoles) {
      missingSkills.push({ skill: "Agile/Scrum Certification", frequency: "High" });
      missingSkills.push({ skill: "Conflict Resolution", frequency: "Medium" });
      recommendations.push("Highlight leadership methodologies in your resume.");
    }

    if (missingSkills.length === 0) {
      missingSkills.push({ skill: "Advanced Excel", frequency: "Low" });
      recommendations.push("Review general productivity tools.");
    }

    return {
      missingSkills,
      recommendations,
      message: "Skill gap analysis generated based on your recent applications."
    };
  }

  async getDashboardMentalHealthCheck(userId: string) {
    // Two counts replace loading every application row (status + createdAt)
    // just to tally recent rejections and total volume.
    const [totalApplications, recentRejections] = await Promise.all([
      prisma.jobApplication.count({ where: { userId } }),
      prisma.jobApplication.count({
        where: {
          userId,
          status: ApplicationStatus.REJECTED,
          createdAt: { gte: daysAgo(7) }
        }
      })
    ]);

    let healthStatus = "Good";
    let message = "You're doing great! Keep up the positive momentum.";

    if (recentRejections >= 3) {
      healthStatus = "Stressed";
      message = "You've faced a few rejections recently. It's perfectly normal, but remember to take a break if you need it. Mental health comes first!";
    } else if (totalApplications > 50) {
      healthStatus = "At Risk of Burnout";
      message = "You're applying at a very high volume. Make sure to prioritize quality over quantity and take some time to recharge.";
    }

    return {
      healthStatus,
      recentRejections,
      totalApplications,
      recommendation: message,
      generatedAt: new Date().toISOString()
    };
  }

  async getInterviewConfidenceScore(userId: string) {
    // groupBy replaces loading every row just to tally interviews vs volume.
    const statusRows = await prisma.jobApplication.groupBy({
      by: ["status"],
      where: { userId },
      _count: { _all: true }
    });

    const counts: Record<string, number> = {};
    for (const row of statusRows) {
      counts[row.status] = row._count._all;
    }

    const totalApplications = statusRows.reduce((sum, row) => sum + row._count._all, 0);

    if (totalApplications === 0) {
      return {
        userId,
        confidenceScore: 0,
        level: "Beginner",
        advice: "Start applying to jobs and completing mock interviews to build your confidence score.",
        factors: []
      };
    }

    const interviews =
      (counts[ApplicationStatus.INTERVIEW] ?? 0) + (counts[ApplicationStatus.OFFER] ?? 0);
    let baseScore = 40; // Base baseline
    
    const factors = [];
    if (interviews > 0) {
      baseScore += Math.min(interviews * 10, 40);
      factors.push({ factor: "Recent Interviews", impact: "+ Positive" });
    } else {
      factors.push({ factor: "Recent Interviews", impact: "Needs Improvement" });
    }

    if (totalApplications > 10) {
      baseScore += 10;
      factors.push({ factor: "Application Volume", impact: "+ Positive" });
    }

    // Cap at 99
    const finalScore = Math.min(baseScore, 99);
    
    let level = "Developing";
    let advice = "Keep practicing mock interviews to improve your delivery.";
    if (finalScore >= 80) {
      level = "Highly Confident";
      advice = "You're in a great spot! Trust your preparation.";
    } else if (finalScore >= 60) {
      level = "Prepared";
      advice = "You are ready, but could use a bit more polish on behavioral questions.";
    }

    return {
      userId,
      confidenceScore: finalScore,
      level,
      advice,
      factors,
      generatedAt: new Date().toISOString()
    };
  }

  async suggestNextAction(userId: string) {
    const upcomingInterviews = await prisma.jobApplication.findMany({
      where: { userId, status: "INTERVIEW" },
      orderBy: { createdAt: 'desc' },
      take: 1
    });

    if (upcomingInterviews.length > 0) {
      return {
        userId,
        suggestedAction: "Prepare for your upcoming interview",
        details: `You have an active interview process with ${upcomingInterviews[0].companyName}. Review your notes and practice common questions.`,
        actionType: "INTERVIEW_PREP",
        targetId: upcomingInterviews[0].id
      };
    }

    const recentApplications = await prisma.jobApplication.findMany({
      where: { userId, status: "APPLIED" },
      orderBy: { createdAt: 'desc' },
      take: 1
    });

    if (recentApplications.length > 0) {
      const daysSinceApplied = (Date.now() - recentApplications[0].createdAt.getTime()) / MS_PER_DAY;
      if (daysSinceApplied >= 7) {
        return {
          userId,
          suggestedAction: "Follow up on a recent application",
          details: `It's been over a week since you applied to ${recentApplications[0].companyName}. Consider sending a polite follow-up email.`,
          actionType: "FOLLOW_UP",
          targetId: recentApplications[0].id
        };
      }
    }

    return {
      userId,
      suggestedAction: "Apply to new jobs",
      details: "Your pipeline is looking a bit light. Try to submit at least 2 new applications today.",
      actionType: "APPLY",
      targetId: null
    };
  }

  async getJobSearchHealthScore(userId: string) {
    // A simplified algorithm to determine the overall "health" of the job search.
    // It considers recent applications (velocity) and active interviews (progress).

    const now = new Date();
    const thirtyDaysAgo = new Date(now.getTime() - 30 * MS_PER_DAY);

    const activeInterviews = await prisma.jobApplication.count({
      where: {
        userId,
        status: "INTERVIEW"
      }
    });

    const recentApplications = await prisma.jobApplication.count({
      where: {
        userId,
        createdAt: { gte: thirtyDaysAgo }
      }
    });

    let score = 50; // Base score

    // Add points for recent applications (up to 30 points)
    score += Math.min(recentApplications * 2, 30);

    // Add points for active interviews (up to 20 points)
    score += Math.min(activeInterviews * 10, 20);

    let healthStatus = "Needs Attention";
    if (score >= 80) healthStatus = "Excellent";
    else if (score >= 60) healthStatus = "Good";

    return {
      userId,
      healthScore: score,
      status: healthStatus,
      metrics: {
        activeInterviews,
        recentApplications
      },
      generatedAt: now.toISOString()
    };
  }

  async suggestNetworkingAction(userId: string) {
    // Generate a networking suggestion based on user's recent activity
    const now = new Date();
    const suggestions = [
      {
        action: "Connect with a Recruiter",
        description: "Reach out to an internal recruiter at one of your top target companies on LinkedIn.",
        difficulty: "Medium"
      },
      {
        action: "Request an Informational Interview",
        description: "Find an alumni from your university working in your desired role and ask for a 15-minute chat.",
        difficulty: "Hard"
      },
      {
        action: "Engage with Industry Content",
        description: "Leave a thoughtful comment on a recent post from a thought leader in your field.",
        difficulty: "Easy"
      },
      {
        action: "Update Your Profile Headline",
        description: "Ensure your LinkedIn headline accurately reflects the roles you are targeting.",
        difficulty: "Easy"
      }
    ];

    // Pick a random suggestion for variety
    const randomIndex = Math.floor(Math.random() * suggestions.length);
    const selectedSuggestion = suggestions[randomIndex];

    return {
      userId,
      ...selectedSuggestion,
      generatedAt: now.toISOString()
    };
  }

  async suggestUpskillingResource(userId: string) {
    const now = new Date();
    
    // In a real application, you would query the user's targeted roles, 
    // skills, or resume gaps, and match them with a database of resources.
    
    const resources = [
      {
        title: "AWS Certified Cloud Practitioner",
        provider: "Coursera",
        type: "Certification",
        estimatedHours: 40,
        relevance: "High (matches 'Cloud Computing' interest)"
      },
      {
        title: "Advanced React Patterns",
        provider: "Frontend Masters",
        type: "Course",
        estimatedHours: 15,
        relevance: "Medium (matches 'Frontend Developer' target role)"
      },
      {
        title: "System Design Interview Prep",
        provider: "Educative.io",
        type: "Interactive Course",
        estimatedHours: 25,
        relevance: "High (prepares for upcoming interviews)"
      }
    ];

    const randomResource = resources[Math.floor(Math.random() * resources.length)];

    return {
      userId,
      resource: randomResource,
      message: "Here is an upskilling resource tailored to your career goals.",
      generatedAt: now.toISOString()
    };
  }

  async suggestResumeUpdate(userId: string) {
    // Find the user's primary resume or most recently updated resume
    const latestResume = await prisma.resume.findFirst({
      where: { userId },
      orderBy: { updatedAt: 'desc' }
    });

    if (!latestResume) {
      return {
        userId,
        needsUpdate: false,
        message: "You haven't created a resume yet. Let's build your first one!",
        actionRequired: "Create Resume",
        checkedAt: new Date().toISOString()
      };
    }

    const now = new Date();
    const daysSinceUpdate = elapsedDays(latestResume.updatedAt, now);

    // Suggest an update if the resume hasn't been touched in over 60 days
    const needsUpdate = daysSinceUpdate > 60;

    return {
      userId,
      needsUpdate,
      resumeId: latestResume.id,
      resumeTitle: latestResume.fileName,
      daysSinceUpdate,
      message: needsUpdate 
        ? `Your resume "${latestResume.fileName}" hasn't been updated in ${daysSinceUpdate} days. Consider adding recent accomplishments to keep it fresh.`
        : `Your resume is up to date (last modified ${daysSinceUpdate} days ago).`,
      actionRequired: needsUpdate ? "Update Resume" : "None",
      checkedAt: now.toISOString()
    };
  }

  async suggestUrgentAction(userId: string) {
    // Check if there are any upcoming interviews within the next 48 hours
    const now = new Date();
    const twoDaysFromNow = new Date(now.getTime() + 2 * MS_PER_DAY);

    const upcomingInterviews = await prisma.jobApplication.findMany({
      where: {
        userId,
        status: 'INTERVIEW',
        updatedAt: {
          gte: now,
          lte: twoDaysFromNow
        }
      },
      take: 1
    });

    if (upcomingInterviews.length > 0) {
      return {
        userId,
        actionRequired: "Prepare for Interview",
        urgency: "High",
        message: `You have an interview coming up for ${upcomingInterviews[0].role} at ${upcomingInterviews[0].companyName}. Review your notes!`,
        generatedAt: now.toISOString()
      };
    }

    // Default action if no urgent items
    return {
      userId,
      actionRequired: "Apply for Jobs",
      urgency: "Low",
      message: "You have no urgent tasks. Take some time to browse new job listings.",
      generatedAt: now.toISOString()
    };
  }

  async suggestMotivation(userId: string) {
    // Basic logic to check recent activity to decide on the type of quote
    const oneWeekAgo = daysAgo(7);

    const recentApps = await prisma.jobApplication.count({
      where: {
        userId,
        createdAt: { gte: oneWeekAgo }
      }
    });

    let quote = "";
    let context = "";

    if (recentApps === 0) {
      quote = "The secret of getting ahead is getting started.";
      context = "It looks like you haven't applied to any jobs this week. Let's send out a few applications today!";
    } else if (recentApps > 10) {
      quote = "Success is no accident. It is hard work, perseverance, learning, studying, sacrifice and most of all, love of what you are doing or learning to do.";
      context = "You're on fire! You've submitted many applications this week. Keep up the great momentum.";
    } else {
      quote = "Perseverance is failing 19 times and succeeding the 20th.";
      context = "You are making steady progress. Consistency is key in the job search.";
    }

    return {
      userId,
      quote,
      context,
      recentApplications: recentApps,
      generatedAt: new Date().toISOString()
    };
  }

  async suggestRest(userId: string) {
    const recentApps = await prisma.jobApplication.count({
      where: {
        userId,
        createdAt: { gte: daysAgo(7) }
      }
    });

    const isBurnoutRisk = recentApps > 50;

    return {
      userId,
      recentApplications: recentApps,
      isBurnoutRisk,
      message: isBurnoutRisk
        ? "You've been working extremely hard! Applying to over 50 jobs in a week can lead to burnout. Consider taking a day off to rest and recharge."
        : "Your application pace is sustainable. Remember to take breaks when you need them.",
      evaluatedAt: new Date().toISOString()
    };
  }

  async suggestPortfolioUpdate(userId: string) {
    // Mock logic: randomly decide if the user should update their portfolio
    const needsUpdate = Math.random() > 0.5;

    const suggestions = needsUpdate
      ? [
          "Add a recent project you completed to showcase new skills.",
          "Ensure your GitHub links or personal website are still active.",
          "Write a short case study on a problem you recently solved."
        ]
      : [
          "Your portfolio seems up to date! Continue sharing it with recruiters."
        ];

    return {
      userId,
      needsUpdate,
      suggestions,
      message: needsUpdate 
        ? "It might be time to freshen up your portfolio!" 
        : "Your portfolio is looking good.",
      suggestedAt: new Date().toISOString()
    };
  }

  async getDailyFocusSuggestion(userId: string) {
    const staleThreshold = daysAgo(7);

    // Four counts replace loading every application row; the suggestion only
    // needs pipeline tallies, all computable in the database.
    const [totalApplications, interviews, offers, staleCount] = await Promise.all([
      prisma.jobApplication.count({ where: { userId } }),
      prisma.jobApplication.count({
        where: { userId, status: ApplicationStatus.INTERVIEW }
      }),
      prisma.jobApplication.count({
        where: { userId, status: ApplicationStatus.OFFER }
      }),
      prisma.jobApplication.count({
        where: {
          userId,
          status: {
            notIn: [ApplicationStatus.REJECTED, ApplicationStatus.WITHDRAWN, ApplicationStatus.SAVED]
          },
          updatedAt: { lt: staleThreshold }
        }
      })
    ]);

    let focus: string;
    let action: string;
    if (offers > 0) {
      focus = "evaluate-offer";
      action = `Review the ${offers} open offer(s) and respond — timing matters for negotiation leverage.`;
    } else if (interviews > 0) {
      focus = "prep-interview";
      action = `Prepare for your ${interviews} active interview pipeline(s): rehearse STAR stories for the top 3 questions.`;
    } else if (staleCount > 0) {
      focus = "follow-up";
      action = `Send a polite follow-up on ${staleCount} application(s) untouched for 7+ days.`;
    } else {
      focus = "apply";
      action = "Pipeline looks fresh — apply to 2 new roles today to keep momentum.";
    }

    return {
      userId,
      focus,
      action,
      counts: {
        total: totalApplications,
        interviews,
        offers,
        stale: staleCount
      },
      suggestedAt: new Date().toISOString()
    };
  }

  async trackWeeklyGoalProgress(userId: string, targetApplications: number) {
    // Match the route schema's bound: a positive whole number up to 1000.
    // The cap keeps the pace calculation meaningful for internal callers too.
    if (
      !Number.isFinite(targetApplications) ||
      targetApplications < 1 ||
      targetApplications > 1000
    ) {
      throw ApiError.badRequest(
        "targetApplications must be a positive number up to 1000.",
      );
    }

    const weekStart = startOfWeek(new Date(), { weekStartsOn: 1 });
    const applicationsThisWeek = await prisma.jobApplication.count({
      where: { userId, appliedDate: { gte: weekStart } },
    });
    const totalApplications = await prisma.jobApplication.count({ where: { userId } });

    const progressPercent = Math.min(100, Math.round((applicationsThisWeek / targetApplications) * 100));

    const now = new Date();
    const dayOfWeek = ((now.getDay() + 6) % 7) + 1; // Monday = 1
    const daysLeft = 7 - dayOfWeek;
    const remaining = Math.max(targetApplications - applicationsThisWeek, 0);
    const paceRequired = daysLeft > 0 ? Math.ceil(remaining / daysLeft) : remaining;

    let pace: "ahead" | "on-track" | "behind";
    if (progressPercent >= 100) pace = "ahead";
    else if (remaining === 0) pace = "on-track";
    else pace = dayOfWeek <= 4 && progressPercent < (dayOfWeek / 4) * 100 ? "behind" : "on-track";

    return {
      userId,
      targetApplications,
      applicationsThisWeek,
      totalApplications,
      progressPercent,
      pace,
      daysLeftInWeek: daysLeft,
      applicationsNeededPerDay: paceRequired,
      message: progressPercent >= 100
        ? `Weekly goal of ${targetApplications} applications smashed — ${applicationsThisWeek} logged.`
        : pace === "behind"
          ? `Behind pace: ${applicationsThisWeek}/${targetApplications} done, needs ${paceRequired}/day for the rest of the week.`
          : `${applicationsThisWeek}/${targetApplications} applications this week (${progressPercent}%). Keep the pace.`,
      trackedAt: new Date().toISOString()
    };
  }

  async getStreakGuardian(userId: string) {
    await requireUser(userId);

    // Bounded scan: streaks and "last activity" depend only on recent rows,
    // so a user with years of history never loads every application.
    const applications = await prisma.jobApplication.findMany({
      where: { userId },
      select: { appliedDate: true, updatedAt: true },
      orderBy: { updatedAt: "desc" },
      take: 500
    });

    const activeDays = new Set<string>();
    for (const application of applications) {
      if (application.appliedDate) activeDays.add(dateKey(application.appliedDate));
      activeDays.add(dateKey(application.updatedAt));
    }

    let currentStreak = 0;
    for (let offset = 0; ; offset += 1) {
      const key = dateKey(daysAgo(offset));
      // Today does not count against the streak until the day ends.
      if (offset === 0 && !activeDays.has(key)) continue;
      if (!activeDays.has(key)) break;
      currentStreak += 1;
    }

    const lastActivityDays = applications.length === 0
      ? null
      : Math.min(
          ...applications.map((application) =>
            elapsedDays(application.appliedDate ?? application.updatedAt)
          )
        );

    // A streak is at risk once two consecutive quiet days appear.
    const atRisk = currentStreak > 0 && (lastActivityDays ?? 99) >= 2;
    const broken = currentStreak === 0;

    let guardAction: string;
    if (broken) {
      guardAction = "No active streak yet — update one application or log a new one today to start.";
    } else if (atRisk) {
      guardAction = `Streak of ${currentStreak} days is at risk. Touch a single application today to keep it alive.`;
    } else {
      guardAction = `Streak of ${currentStreak} days is safe for today. Aim for ${Math.max(currentStreak + 1, 3)} days next.`;
    }

    return {
      userId,
      currentStreak,
      lastActivityDaysAgo: lastActivityDays,
      status: broken ? "broken" : atRisk ? "at_risk" : "healthy",
      guardAction,
      checkedAt: new Date().toISOString()
    };
  }

  async getApplicationCadenceProfile(userId: string) {
    await requireUser(userId);

    // Bounded scan: the day-of-week distribution is a profile metric; the cap
    // keeps multi-year histories from loading every row.
    const applications = await prisma.jobApplication.findMany({
      where: { userId },
      select: { appliedDate: true },
      orderBy: { createdAt: "desc" },
      take: 500
    });

    const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    const perDay: number[] = new Array(7).fill(0);
    for (const application of applications) {
      perDay[application.appliedDate!.getDay()] += 1;
    }

    const total = applications.length;
    const distribution = DAY_NAMES.map((day, index) => ({
      day,
      count: perDay[index],
      sharePercent: total === 0 ? 0 : Math.round((perDay[index] / total) * 100),
    }));

    const busiestIndex = perDay.indexOf(Math.max(...perDay));
    const quietestIndex = perDay.indexOf(Math.min(...perDay));
    const weekendShare =
      total === 0 ? 0 : Math.round(((perDay[0] + perDay[6]) / total) * 100);

    return {
      userId,
      trackedApplications: total,
      distribution,
      busiestDay: total === 0 ? null : DAY_NAMES[busiestIndex],
      quietestDay: total === 0 ? null : DAY_NAMES[quietestIndex],
      weekendSharePercent: weekendShare,
      message: total < 5
        ? "Not enough applications logged yet to read a cadence — keep applying to unlock this profile."
        : weekendShare > 40
          ? `You apply heavily on weekends (${weekendShare}%) — recruiters reply on weekdays, consider shifting to ${DAY_NAMES[1]}–${DAY_NAMES[4]}.`
          : `Your rhythm peaks on ${DAY_NAMES[busiestIndex]}; ${DAY_NAMES[quietestIndex]} is your wasted day.`,
      profiledAt: new Date().toISOString()
    };
  }

  async getExecutiveBriefing(userId: string) {
    await requireUser(userId);

    // Counts and single-row lookups replace three full scans: the briefing
    // only needs totals, the most recently updated active job, the primary
    // resume, and a completed-interview tally.
    const [totalApplications, activePipelineCount, topPriorityJob, resumes, interviewsCompleted] =
      await Promise.all([
        prisma.jobApplication.count({ where: { userId } }),
        prisma.jobApplication.count({
          where: { userId, status: { in: [ApplicationStatus.APPLIED, ApplicationStatus.INTERVIEW] } }
        }),
        prisma.jobApplication.findFirst({
          where: { userId, status: { in: [ApplicationStatus.APPLIED, ApplicationStatus.INTERVIEW] } },
          orderBy: { updatedAt: "desc" },
          select: { companyName: true, role: true }
        }),
        prisma.resume.findMany({
          where: { userId },
          select: { fileName: true, isPrimary: true },
          orderBy: { isPrimary: "desc" },
          take: 20
        }),
        prisma.interviewSession.count({ where: { userId, status: "COMPLETED" } })
      ]);

    const primaryResume = resumes.find((r) => r.isPrimary) ?? resumes[0];

    return {
      userId,
      totalApplications,
      activePipelineCount,
      primaryResumeName: primaryResume?.fileName ?? null,
      interviewsCompleted,
      topPriorityJob: topPriorityJob
        ? { companyName: topPriorityJob.companyName, role: topPriorityJob.role }
        : null,
      readinessStatus: resumes.length > 0 && totalApplications > 0
        ? "Active Search"
        : resumes.length > 0
          ? "Resume Ready"
          : "Setup Needed",
      generatedAt: new Date().toISOString(),
    };
  }

  async getSearchVelocityBenchmark(userId: string) {
    const thirtyDaysAgo = daysAgo(30);

    // A plain count replaces loading every row for the window just to tally it.
    const applicationsPast30Days = await prisma.jobApplication.count({
      where: {
        userId,
        appliedDate: { gte: thirtyDaysAgo },
      }
    });

    const weeklyAverage = Math.round((applicationsPast30Days / 4.2) * 10) / 10;
    
    // Benchmark targets
    const targetWeekly = 5;
    const paceStatus = weeklyAverage >= targetWeekly
      ? "On Track"
      : weeklyAverage >= 2
        ? "Moderate"
        : "Low Momentum";

    return {
      userId,
      applicationsPast30Days,
      weeklyAverageCadence: weeklyAverage,
      targetWeeklyCadence: targetWeekly,
      paceStatus,
      recommendation: paceStatus === "On Track"
        ? "Exceptional velocity! Continue focusing on interview preparation."
        : "Aim for 1 application per weekday to reach the optimal active search benchmark.",
    };
  }
}
