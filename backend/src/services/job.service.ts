import prisma from "../config/prisma";
import { $Enums, Prisma } from "@prisma/client";
import { ACTIVE_APPLICATION_STATUSES } from "../constants";
import { ApiError } from "../utils/ApiError";
import { stringList } from "../utils/collections";
import { requireUser } from "../utils/user";
import { requireOwnedJob } from "../utils/job";
import { daysAgo, elapsedDays, isValidIsoDateString, MS_PER_DAY } from "../utils/dates";
import { randInt, percentOf } from "../utils/math";
import { formatSalaryRange, parseSalaryBounds, parseSalaryFigures } from "../utils/salary";

/**
 * Appends a structured note entry to existing notes with a single newline
 * between them, trimming blanks so repeated edits never stack empty lines.
 */
const appendNoteEntry = (
  existing: string | null | undefined,
  entry: string,
): string => {
  const base = (existing || "").trim();
  const addition = entry.trim();
  if (!base) return addition;
  if (!addition) return base;
  return `${base}\n${addition}`;
};

const requireNonBlankString = (value: unknown, message: string): string => {
  if (typeof value !== "string" || value.trim() === "") {
    throw ApiError.badRequest(message);
  }
  return value.trim();
};

const optionalNullableString = (
  value: unknown,
  label: string,
): string | null | undefined => {
  if (value === undefined) return undefined;
  if (typeof value !== "string") {
    throw ApiError.badRequest(`${label} must be a string`);
  }
  return value.trim() || null;
};

/**
 * Service handling all business logic and database interactions for Job Applications.
 */
export class JobService {
  async getJobs(
    userId: string,
    query?: {
      search?: string;
      status?: string;
      location?: string;
      remoteOnly?: boolean;
      dateFrom?: string;
      dateTo?: string;
      sortBy?: string;
      sortOrder?: string;
    }
  ) {
    // Initialize base query filtering by the authenticated user
    const where: Prisma.JobApplicationWhereInput = { userId };
    if (query?.status) {
      // An unknown status from the client must be a 400, not a Prisma 500.
      if (!Object.values($Enums.ApplicationStatus).includes(query.status as $Enums.ApplicationStatus)) {
        throw ApiError.badRequest(`Unknown status filter "${query.status}".`);
      }
      where.status = query.status as $Enums.ApplicationStatus;
    }
    if (query?.dateFrom || query?.dateTo) {
      const appliedDate: Prisma.DateTimeFilter = {};
      if (query.dateFrom) {
        const start = new Date(query.dateFrom);
        if (Number.isNaN(start.getTime())) {
          throw ApiError.badRequest("dateFrom and dateTo must be valid dates.");
        }
        appliedDate.gte = start;
      }
      if (query.dateTo) {
        const endExclusive = new Date(query.dateTo);
        if (Number.isNaN(endExclusive.getTime())) {
          throw ApiError.badRequest("dateFrom and dateTo must be valid dates.");
        }
        // Include the whole end day, not just midnight of it. Filter dates parse
        // as UTC (date-only strings carry no timezone), so the end of day must
        // be extended in UTC as well — a local setHours would shrink the window
        // by the server's offset from UTC on non-UTC hosts.
        const end = new Date(endExclusive);
        end.setUTCHours(23, 59, 59, 999);
        appliedDate.lte = end;
      }
      where.appliedDate = appliedDate;
    }
    if (query?.search) {
      where.OR = [
        { companyName: { contains: query.search, mode: "insensitive" } },
        { role: { contains: query.search, mode: "insensitive" } },
        { location: { contains: query.search, mode: "insensitive" } },
        { notes: { contains: query.search, mode: "insensitive" } },
      ];
    }
    // Location constraints compose with AND: an explicit location filter and
    // remoteOnly can both apply without overwriting each other.
    const locationFilters: Prisma.JobApplicationWhereInput[] = [];
    if (query?.location) {
      locationFilters.push({
        location: { contains: query.location, mode: "insensitive" },
      });
    }
    if (query?.remoteOnly) {
      locationFilters.push({
        location: { contains: "remote", mode: "insensitive" },
      });
    }
    if (locationFilters.length === 1) {
      where.location = locationFilters[0].location;
    } else if (locationFilters.length > 1) {
      const existingAnd = Array.isArray(where.AND) ? where.AND : [];
      where.AND = [...existingAnd, ...locationFilters];
    }
    let orderBy: Prisma.JobApplicationOrderByWithRelationInput = { appliedDate: "desc" };
    if (query?.sortBy) {
      const validSortFields = ["appliedDate", "companyName", "status", "createdAt"] as const;
      if (validSortFields.includes(query.sortBy as (typeof validSortFields)[number])) {
        // Replace the default sort rather than adding a second key: keeping
        // appliedDate as the primary key would silently override the requested
        // sort field.
        const direction: Prisma.SortOrder =
          query.sortOrder === "asc" ? "asc" : "desc";
        orderBy = {
          [query.sortBy]: direction,
        } as Prisma.JobApplicationOrderByWithRelationInput;
      }
    }
    // Bounded scan: the list endpoint feeds a scrolling UI, and applications
    // accumulate forever, so an unbounded findMany would transfer every job a
    // power user ever tracked. The cap sits far above any realistic list and
    // the existing sort keeps the newest-first window predictable.
    return prisma.jobApplication.findMany({ where, orderBy, take: 500 });
  }

  async getJobById(userId: string, id: string) {
    return requireOwnedJob(userId, id);
  }

  /**
   * Verifies that a resume id belongs to the user before it is attached to a
   * job application. Foreign keys alone only prove the resume exists, so
   * without this check one user could link (and later reference) another
   * user's resume.
   */
  private async assertResumeOwnedByUser(
    userId: string,
    resumeId?: string
  ): Promise<void> {
    const cleanId = typeof resumeId === "string" ? resumeId.trim() : "";
    if (!cleanId) return;
    const resume = await prisma.resume.findFirst({
      where: { id: cleanId, userId },
      select: { id: true },
    });
    if (!resume) {
      throw ApiError.badRequest("The selected resume could not be found");
    }
  }

  async createJob(
    userId: string,
    data: {
      companyName: string;
      role: string;
      jobUrl?: string;
      salaryRange?: string;
      location?: string;
      status?: $Enums.ApplicationStatus;
      notes?: string;
      resumeId?: string;
    }
  ) {
    const companyName = requireNonBlankString(data.companyName, "Company name is required");
    const role = requireNonBlankString(data.role, "Role is required");
    if (data.status !== undefined) {
      this.assertValidStatus(data.status);
    }
    const jobUrl = optionalNullableString(data.jobUrl, "Job URL") ?? null;
    const salaryRange = optionalNullableString(data.salaryRange, "Salary range") ?? null;
    const location = optionalNullableString(data.location, "Location") ?? null;
    const notes = optionalNullableString(data.notes, "Notes") ?? null;
    const resumeId = optionalNullableString(data.resumeId, "Resume id") ?? null;
    await this.assertResumeOwnedByUser(userId, resumeId ?? undefined);

    return prisma.jobApplication.create({
      data: {
        userId,
        companyName,
        role,
        jobUrl,
        salaryRange,
        location,
        status: data.status ?? "SAVED",
        notes,
        resumeId,
      },
    });
  }

  async updateJob(
    userId: string,
    id: string,
    data: Partial<{
      companyName: string;
      role: string;
      jobUrl: string;
      salaryRange: string;
      location: string;
      status: $Enums.ApplicationStatus;
      notes: string;
      resumeId: string;
    }>
  ) {
    if (data.status !== undefined) {
      this.assertValidStatus(data.status);
    }
    const companyName =
      data.companyName === undefined
        ? undefined
        : requireNonBlankString(data.companyName, "Company name is required");
    const role =
      data.role === undefined
        ? undefined
        : requireNonBlankString(data.role, "Role is required");
    const jobUrl = optionalNullableString(data.jobUrl, "Job URL");
    const salaryRange = optionalNullableString(data.salaryRange, "Salary range");
    const location = optionalNullableString(data.location, "Location");
    const notes = optionalNullableString(data.notes, "Notes");
    const resumeId = optionalNullableString(data.resumeId, "Resume id");

    const job = await this.getJobById(userId, id);
    await this.assertResumeOwnedByUser(userId, resumeId ?? undefined);

    return prisma.jobApplication.update({
      where: { id: job.id },
      data: {
        companyName,
        role,
        jobUrl,
        salaryRange,
        location,
        notes,
        ...(data.status !== undefined ? { status: data.status } : {}),
        ...(data.resumeId !== undefined
          ? { resumeId: resumeId ?? null }
          : {}),
      },
    });
  }

  async deleteJob(userId: string, id: string): Promise<void> {
    const job = await this.getJobById(userId, id);

    await prisma.jobApplication.delete({
      where: { id: job.id },
    });
  }

  private assertValidStatus(status: $Enums.ApplicationStatus) {
    const validStatuses = Object.values($Enums.ApplicationStatus);
    if (!(validStatuses as string[]).includes(status)) {
      throw ApiError.badRequest("Invalid job status provided");
    }
  }

  async updateJobStatus(userId: string, id: string, status: $Enums.ApplicationStatus) {
    this.assertValidStatus(status);

    const job = await this.getJobById(userId, id);

    return prisma.jobApplication.update({
      where: { id: job.id },
      data: { status },
    });
  }

  async updateJobNote(userId: string, id: string, notes: string) {
    // We get the job to ensure it belongs to the user and exists
    const job = await this.getJobById(userId, id);

    const cleanNotes = typeof notes === "string" ? notes.trim() : "";
    if (cleanNotes.length > 2000) {
      throw ApiError.badRequest("Notes must not exceed 2000 characters");
    }

    return prisma.jobApplication.update({
      where: { id: job.id },
      data: { notes: cleanNotes || null },
    });
  }

  async archiveJob(userId: string, id: string) {
    const job = await this.getJobById(userId, id);
    
    // We mock archiving by prefixing the note and setting a terminal status.
    // Only add the marker once so archiving twice does not stack prefixes.
    const existingNotes = job.notes || "";
    const archivedNote = existingNotes.startsWith("[ARCHIVED on ")
      ? existingNotes
      : `[ARCHIVED on ${new Date().toISOString()}]\n${existingNotes}`;

    return prisma.jobApplication.update({
      where: { id: job.id },
      data: { 
        status: "WITHDRAWN", // Using a valid status from the schema as archive state
        notes: archivedNote 
      },
    });
  }

  async getJobsAnalytics(userId: string) {
    // Aggregate in the database instead of pulling every row into memory:
    // groupBy returns one row per status and count returns the total, so a
    // user with thousands of applications no longer transfers the whole set
    // over the wire just to compute ratios.
    const [statusRows, total] = await Promise.all([
      prisma.jobApplication.groupBy({
        by: ["status"],
        where: { userId },
        _count: { _all: true },
      }),
      prisma.jobApplication.count({ where: { userId } }),
    ]);

    const counts: Record<string, number> = {};
    for (const row of statusRows) {
      counts[row.status] = row._count._all;
    }

    const applied = counts['APPLIED'] || 0;
    const interviewing = counts['INTERVIEW'] || 0;
    const offers = counts['OFFER'] || 0;

    return {
      total,
      saved: counts['SAVED'] || 0,
      applied,
      interviewing,
      offers,
      rejected: counts['REJECTED'] || 0,
      withdrawn: counts['WITHDRAWN'] || 0,
      // Derived funnel rates via the shared percentOf zero-guard: each rate
      // is 0 when its upstream stage is empty, matching the previous
      // hand-rolled Math.round((part / total) * 100) math.
      appliedRate: percentOf(applied, total),
      interviewRate: percentOf(interviewing, applied),
      offerRate: percentOf(offers, interviewing),
    };
  }

  async bulkUpdateJobStatus(userId: string, jobIds: string[], status: $Enums.ApplicationStatus) {
    this.assertValidStatus(status);

    if (
      !Array.isArray(jobIds) ||
      jobIds.length === 0 ||
      jobIds.some((id) => typeof id !== "string")
    ) {
      throw ApiError.badRequest("No job IDs provided for bulk update");
    }

    const updated = await prisma.jobApplication.updateMany({
      where: { 
        id: { in: jobIds },
        userId 
      },
      data: { status },
    });

    return { count: updated.count };
  }

  async bulkDeleteJobs(userId: string, jobIds: string[]) {
    if (
      !Array.isArray(jobIds) ||
      jobIds.length === 0 ||
      jobIds.some((id) => typeof id !== "string")
    ) {
      throw ApiError.badRequest("No job IDs provided for bulk deletion");
    }

    const deleted = await prisma.jobApplication.deleteMany({
      where: { 
        id: { in: jobIds },
        userId 
      },
    });

    return { count: deleted.count };
  }

  async bulkArchiveJobs(userId: string, jobIds: string[]) {
    if (
      !Array.isArray(jobIds) ||
      jobIds.length === 0 ||
      jobIds.some((id) => typeof id !== "string")
    ) {
      throw ApiError.badRequest("No job IDs provided for bulk archive");
    }

    // Bulk update the status to WITHDRAWN (which acts as our archive state)
    const archived = await prisma.jobApplication.updateMany({
      where: { 
        id: { in: jobIds },
        userId 
      },
      data: { status: "WITHDRAWN" },
    });

    return { count: archived.count };
  }

  async getJobsNeedingFollowUp(userId: string) {
    const fourteenDaysAgo = daysAgo(14);

    const jobs = await prisma.jobApplication.findMany({
      where: {
        userId,
        status: { in: ACTIVE_APPLICATION_STATUSES },
        updatedAt: { lte: fourteenDaysAgo }
      },
      orderBy: { updatedAt: "asc" },
      // Only the fields the follow-up digest reads; the heavy notes and
      // salary columns stay in the database.
      select: {
        id: true,
        companyName: true,
        role: true,
        status: true,
        updatedAt: true,
      },
      take: 10
    });

    return jobs.map(job => ({
      id: job.id,
      companyName: job.companyName,
      role: job.role,
      status: job.status,
      daysSinceLastUpdate: Math.floor((Date.now() - job.updatedAt.getTime()) / MS_PER_DAY),
      suggestedAction: job.status === "APPLIED" 
        ? "Send a polite follow-up email to the recruiter."
        : "Check in on your interview feedback."
    }));
  }

  async getJobNotesSummary(userId: string) {
    const jobsWithNotes = await prisma.jobApplication.findMany({
      where: {
        userId,
        notes: { not: "" }
      },
      select: {
        id: true,
        companyName: true,
        role: true,
        notes: true,
        updatedAt: true
      },
      orderBy: { updatedAt: "desc" },
      take: 20
    });

    const totalNotesLength = jobsWithNotes.reduce((acc, job) => acc + (job.notes?.length || 0), 0);

    return {
      totalJobsWithNotes: jobsWithNotes.length,
      averageNoteLength: jobsWithNotes.length > 0 ? Math.round(totalNotesLength / jobsWithNotes.length) : 0,
      recentNotes: jobsWithNotes.slice(0, 5)
    };
  }

  async getJobActionItems(userId: string) {
    // Bounded scan: only the top 5 action items are ever returned, so loading
    // every active job just to slice 5 would transfer unbounded rows for power
    // users. Jobs are already newest-first, and the cap is far above the 5
    // returned so recent follow-ups are never missed.
    const jobs = await prisma.jobApplication.findMany({
      where: { userId, status: { notIn: ["REJECTED", "WITHDRAWN", "SAVED"] } },
      orderBy: { updatedAt: "desc" },
      take: 50,
    });

    const actionItems: {
      jobId: string;
      company: string;
      role: string;
      type: string;
      priority: string;
      message: string;
    }[] = [];
    const now = Date.now();

    const pushItem = (
      job: (typeof jobs)[number],
      type: string,
      priority: string,
      message: string,
    ) => {
      actionItems.push({
        jobId: job.id,
        company: job.companyName,
        role: job.role,
        type,
        priority,
        message,
      });
    };

    for (const job of jobs) {
      const daysSinceUpdate = Math.floor((now - job.updatedAt.getTime()) / MS_PER_DAY);
      
      if (job.status === "APPLIED" && daysSinceUpdate >= 7) {
        pushItem(
          job,
          "FOLLOW_UP",
          daysSinceUpdate >= 14 ? "HIGH" : "MEDIUM",
          `It's been ${daysSinceUpdate} days since you applied. Consider sending a follow-up email.`
        );
      } else if (job.status === "INTERVIEW") {
        pushItem(
          job,
          "PREPARE",
          "HIGH",
          "You have an active interview phase. Have you practiced your mock interviews recently?"
        );
      } else if (job.status === "OFFER" && daysSinceUpdate >= 3) {
        pushItem(
          job,
          "DECISION",
          "HIGH",
          "You received an offer recently. Don't forget to negotiate or respond by the deadline."
        );
      }
    }

    return actionItems.slice(0, 5); // Return top 5 most relevant action items
  }

  async getJobApplicationVelocity(userId: string) {
    const fourWeeksAgo = daysAgo(28);
    
    const applications = await prisma.jobApplication.findMany({
      where: {
        userId,
        createdAt: { gte: fourWeeksAgo },
      },
      select: { createdAt: true },
    });

    const weeklyVelocity = [0, 0, 0, 0]; // Week 1 (oldest), Week 2, Week 3, Week 4 (current)
    const now = Date.now();

    for (const app of applications) {
      const applicationAgeInDays = Math.floor((now - app.createdAt.getTime()) / MS_PER_DAY);

      if (applicationAgeInDays < 7) weeklyVelocity[3]++;
      else if (applicationAgeInDays < 14) weeklyVelocity[2]++;
      else if (applicationAgeInDays < 21) weeklyVelocity[1]++;
      // The query already excludes anything older than the 4-week window, so
      // any remaining row belongs in the oldest bucket even if elapsed time
      // rounds it to exactly 28 days.
      else weeklyVelocity[0]++;
    }

    const currentPace = weeklyVelocity[3];
    const previousPace = weeklyVelocity[2];
    
    let trend = "stable";
    if (currentPace > previousPace) trend = "increasing";
    else if (currentPace < previousPace) trend = "decreasing";

    return {
      totalLast4Weeks: applications.length,
      weeklyVelocity,
      currentPace,
      trend,
      message: trend === "decreasing" ? "Your application velocity has dropped recently. Try to submit a few more this week!" : "Great job maintaining your application momentum!"
    };
  }

  async getDeadlineReminders(userId: string) {
    // Find active jobs that might have an impending deadline (like an assignment or interview)
    const activeJobs = await prisma.jobApplication.findMany({
      where: { 
        userId, 
        status: { in: ACTIVE_APPLICATION_STATUSES }
      },
      orderBy: { updatedAt: "desc" },
      // The reminder builder only reads identity, status, and the notes text
      // it scans for deadline cues; the other columns stay in the database.
      select: {
        id: true,
        companyName: true,
        role: true,
        status: true,
        notes: true,
      },
      take: 10
    });

    if (activeJobs.length === 0) {
      return {
        // Keep the response shape identical to the populated branch so
        // clients never have to special-case the empty state.
        totalReminders: 0,
        reminders: [],
        message: "No impending deadlines found for your active applications."
      };
    }

    const reminders: {
      jobId: string;
      companyName: string;
      role: string;
      type: string;
      urgency: string;
      daysLeft: number;
      message: string;
    }[] = [];
    
    // Mock analyzing notes for dates or deadlines
    const pushReminder = (
      job: (typeof activeJobs)[number],
      type: string,
      urgency: string,
      daysLeft: number,
    ) => {
      reminders.push({
        jobId: job.id,
        companyName: job.companyName,
        role: job.role,
        type,
        urgency,
        daysLeft,
        message: `${type} for ${job.companyName} is in approximately ${daysLeft} days.`
      });
    };

    for (const job of activeJobs) {
      const lowerNotes = (job.notes || "").toLowerCase();
      
      let type = "General Follow Up";
      let urgency = "Low";
      let daysLeft = randInt(1, 10); // Mock 1 to 10 days
      
      if (lowerNotes.includes("assignment") || lowerNotes.includes("take-home") || lowerNotes.includes("test")) {
        type = "Assessment Deadline";
        urgency = "High";
        daysLeft = randInt(1, 3); // Mock 1 to 3 days
      } else if (job.status === "INTERVIEW") {
        type = "Upcoming Interview";
        urgency = "High";
        daysLeft = randInt(1, 5); // Mock 1 to 5 days
      }

      pushReminder(job, type, urgency, daysLeft);
    }

    // Sort by most urgent
    reminders.sort((a, b) => a.daysLeft - b.daysLeft);

    return {
      totalReminders: reminders.length,
      reminders: reminders.slice(0, 5), // Return top 5 urgent reminders
      // Keep the response shape identical to the empty branch so clients
      // never have to special-case the populated state.
      message: `${reminders.length} reminder(s) for your active applications.`,
    };
  }

  async getSalaryNegotiationPrep(userId: string, jobId: string) {
    const job = await this.getJobById(userId, jobId);
    
    // Fallbacks if no numeric salary range can be parsed.
    const salaryBounds = job.salaryRange
      ? parseSalaryBounds(job.salaryRange)
      : null;
    const hasSalaryInfo = salaryBounds !== null;
    
    let lowEnd = 90000;
    let highEnd = 130000;

    if (salaryBounds) {
      lowEnd = salaryBounds.min;
      highEnd = salaryBounds.max;
    }

    const marketAverage = Math.round((lowEnd + highEnd) / 2);
    const targetAsk = Math.round(highEnd * 1.05); // Aim 5% above the top of the range

    return {
      jobId,
      company: job.companyName,
      role: job.role,
      hasSalaryInfo,
      salaryRangeDisplay: formatSalaryRange(salaryBounds),
      marketAverage: `$${marketAverage.toLocaleString()}`,
      recommendedTargetAsk: `$${targetAsk.toLocaleString()}`,
      negotiationTips: [
        "Express excitement about the role before mentioning compensation.",
        `Anchor high but within reason. We recommend starting your ask around $${targetAsk.toLocaleString()}.`,
        "If base salary is rigid, pivot to asking for a sign-on bonus or extra equity.",
        "Highlight your specific past achievements that justify being at the top of their band."
      ]
    };
  }

  async getInterviewPrepChecklist(userId: string, jobId: string) {
    const job = await this.getJobById(userId, jobId);
    
    // We base the checklist on the role
    const roleLower = (job.role || "").toLowerCase();
    
    let technicalTasks = [
      "Review the core technologies listed in the job description",
      "Prepare a 2-minute 'Tell me about yourself' pitch",
      "Research the company's recent news or product launches"
    ];

    if (roleLower.includes("manager") || roleLower.includes("lead")) {
      technicalTasks = [
        ...technicalTasks,
        "Prepare examples of how you resolve team conflicts",
        "Review project management methodologies you've used",
        "Formulate questions about team structure and current challenges"
      ];
    } else if (roleLower.includes("engineer") || roleLower.includes("developer")) {
      technicalTasks = [
        ...technicalTasks,
        "Practice 2-3 LeetCode medium questions",
        "Review system design basics (Load balancers, Caching, Databases)",
        "Prepare questions about their tech stack and deployment process"
      ];
    }

    return {
      jobId,
      company: job.companyName,
      role: job.role,
      checklist: [
        { category: "Research", tasks: [
          "Read the company's 'About Us' and 'Mission' pages",
          "Check the interviewer's LinkedIn profile (if known)",
          "Understand the company's main product/service and target audience"
        ]},
        { category: "Role-Specific Prep", tasks: technicalTasks },
        { category: "Logistics", tasks: [
          "Ensure your background is clean and well-lit (if virtual)",
          "Test your microphone and camera (if virtual)",
          "Have a notebook and pen ready",
          "Have your resume open for reference"
        ]}
      ]
    };
  }

  async estimateCommuteTime(userId: string, id: string) {
    const job = await this.getJobById(userId, id);
    
    if (!job.location || job.location.toLowerCase().includes('remote')) {
      return {
        jobId: id,
        company: job.companyName,
        location: job.location || "Unknown",
        isRemote: true,
        estimatedCommuteMinutes: 0,
        message: "This appears to be a remote role. No commute necessary!"
      };
    }

    // Mock commute calculation
    const distanceMiles = randInt(5, 24); // 5 to 25 miles
    const estimatedMinutes = Math.floor(distanceMiles * 1.5) + randInt(0, 14); // Rough calc + traffic variance
    
    let mode = "Driving";
    if (job.location.toLowerCase().includes('new york') || job.location.toLowerCase().includes('london')) {
      mode = "Public Transit";
    }

    return {
      jobId: id,
      company: job.companyName,
      location: job.location,
      isRemote: false,
      estimatedDistanceMiles: distanceMiles,
      estimatedCommuteMinutes: estimatedMinutes,
      primaryMode: mode,
      message: `Estimated commute is ${estimatedMinutes} minutes each way via ${mode}.`
    };
  }

  async runAutoArchiving(userId: string) {
    const fortyFiveDaysAgo = daysAgo(45);

    // Bounded scan: auto-archiving is a maintenance job, so one run only
    // needs to process a bounded batch; a later run picks up the remainder.
    const staleJobs = await prisma.jobApplication.findMany({
      where: {
        userId,
        status: "APPLIED",
        updatedAt: { lte: fortyFiveDaysAgo }
      },
      select: { id: true, notes: true },
      take: 500
    });

    if (staleJobs.length === 0) {
      return {
        archivedCount: 0,
        message: "No stale job applications found to auto-archive."
      };
    }

    const archivedNotePrefix = `[AUTO-ARCHIVED on ${new Date().toISOString()}] No update for 45+ days.\n`;

    // One transaction instead of a sequential await per row: updateMany
    // cannot prepend to an existing notes column, so each row still needs
    // its own update, but the round trips now run in parallel and commit
    // atomically rather than leaving a half-archived set on failure.
    const archived = await prisma.$transaction(
      staleJobs.map((job) =>
        prisma.jobApplication.update({
          where: { id: job.id },
          data: {
            status: "WITHDRAWN",
            notes: archivedNotePrefix + (job.notes || '')
          }
        })
      )
    );

    return {
      archivedCount: archived.length,
      message: `Successfully auto-archived ${archived.length} stale applications.`
    };
  }

  async scheduleInterview(
    userId: string,
    id: string,
    data: { date: string; type: string; interviewer?: string; link?: string }
  ) {
    const job = await this.getJobById(userId, id);

    const cleanDate = typeof data.date === "string" ? data.date.trim() : "";
    const cleanType = typeof data.type === "string" ? data.type.trim() : "";
    if (!cleanDate || !cleanType) {
      throw ApiError.badRequest("Interview date and type are required.");
    }

    // The route schema bounds these fields; the type guards keep internal
    // callers from appending non-string junk into the job notes.
    if (data.interviewer !== undefined && typeof data.interviewer !== "string") {
      throw ApiError.badRequest("Interviewer must be a string.");
    }
    if (data.link !== undefined && typeof data.link !== "string") {
      throw ApiError.badRequest("Interview link must be a string.");
    }

    if (!isValidIsoDateString(cleanDate)) {
      throw ApiError.badRequest("Invalid date format.");
    }
    const interviewDate = new Date(cleanDate);

    const interviewer = data.interviewer?.trim();
    const link = data.link?.trim();
    const formattedDate = interviewDate.toLocaleString();
    let interviewNote = `[INTERVIEW SCHEDULED]\nDate: ${formattedDate}\nType: ${cleanType}`;
    if (interviewer) interviewNote += `\nInterviewer: ${interviewer}`;
    if (link) interviewNote += `\nLink: ${link}`;

    const updatedNotes = appendNoteEntry(job.notes, interviewNote);

    return prisma.jobApplication.update({
      where: { id: job.id },
      data: {
        status: "INTERVIEW",
        notes: updatedNotes
      }
    });
  }

  async submitInterviewFeedback(userId: string, id: string, feedback: { rating: number, notes: string }) {
    const job = await this.getJobById(userId, id);

    if (job.status !== "INTERVIEW" && job.status !== "OFFER" && job.status !== "REJECTED") {
      throw ApiError.badRequest("Can only submit interview feedback for jobs that reached the interview stage.");
    }

    // A non-numeric rating used to slip past the truthiness check and a
    // non-string notes value crashed on .trim(); both are clean 400s now.
    if (
      typeof feedback.rating !== "number" ||
      !Number.isFinite(feedback.rating) ||
      !Number.isInteger(feedback.rating) ||
      feedback.rating < 1 ||
      feedback.rating > 5
    ) {
      throw ApiError.badRequest("Please provide a valid rating between 1 and 5.");
    }

    if (typeof feedback.notes !== "string" || feedback.notes.trim().length === 0) {
      throw ApiError.badRequest("Feedback notes are required.");
    }

    const feedbackEntry = `[INTERVIEW FEEDBACK - Rating: ${feedback.rating}/5]\nDate: ${new Date().toLocaleDateString()}\nNotes: ${feedback.notes.trim()}`;
    const updatedNotes = appendNoteEntry(job.notes, feedbackEntry);

    return prisma.jobApplication.update({
      where: { id: job.id },
      data: {
        notes: updatedNotes
      }
    });
  }

  async addJobContact(userId: string, id: string, contactData: { name: string, email: string, role: string, linkedin?: string }) {
    const job = await this.getJobById(userId, id);

    // Type guards first: name, role, email, and linkedin are all appended
    // to the job notes, so non-string payloads must never reach that join.
    if (
      typeof contactData.name !== "string" ||
      contactData.name.trim().length === 0
    ) {
      throw ApiError.badRequest("Contact name is required");
    }
    if (
      typeof contactData.role !== "string" ||
      contactData.role.trim().length === 0
    ) {
      throw ApiError.badRequest("Contact role is required");
    }
    if (contactData.email !== undefined && typeof contactData.email !== "string") {
      throw ApiError.badRequest("Contact email must be a string");
    }
    if (
      contactData.linkedin !== undefined &&
      typeof contactData.linkedin !== "string"
    ) {
      throw ApiError.badRequest("Contact LinkedIn URL must be a string");
    }

    // Since we don't have a separate Contacts table, we will append it to notes securely
    const cleanName = contactData.name.trim();
    const cleanRole = contactData.role.trim();
    const cleanEmail = (contactData.email ?? "").trim() || "N/A";
    const cleanLinkedin = (contactData.linkedin ?? "").trim() || "N/A";
    const contactInfo = `[CONTACT ADDED]\nName: ${cleanName}\nRole: ${cleanRole}\nEmail: ${cleanEmail}\nLinkedIn: ${cleanLinkedin}`;
    const updatedNotes = appendNoteEntry(job.notes, contactInfo);

    return prisma.jobApplication.update({
      where: { id: job.id },
      data: {
        notes: updatedNotes
      }
    });
  }

  async duplicateJobApplication(userId: string, id: string) {
    const job = await this.getJobById(userId, id);
    
    // Duplicate the job application with " (Copy)" appended to the role
    // and status reset to SAVED.
    const newJob = await prisma.jobApplication.create({
      data: {
        userId,
        companyName: job.companyName,
        role: `${job.role} (Copy)`,
        jobUrl: job.jobUrl,
        salaryRange: job.salaryRange,
        location: job.location,
        status: "SAVED",
        notes: job.notes ? `[Copied from original]\n${job.notes}` : undefined,
        resumeId: job.resumeId,
      }
    });

    return newJob;
  }

  async restoreJobApplication(userId: string, id: string) {
    const job = await this.getJobById(userId, id);
    
    if (job.status !== "WITHDRAWN" && job.status !== "REJECTED") {
      throw ApiError.badRequest("Only withdrawn or rejected jobs can be restored.");
    }
    
    // We restore it to SAVED status so they can resume application process
    const restoredJob = await prisma.jobApplication.update({
      where: { id: job.id },
      data: { status: "SAVED" }
    });

    return restoredJob;
  }

  async archiveOldApplications(userId: string, olderThanDays: number = 30) {
    if (!Number.isInteger(olderThanDays) || olderThanDays < 1) {
      throw ApiError.badRequest("olderThanDays must be a positive integer.");
    }

    const cutoffDate = daysAgo(olderThanDays);

    const oldJobs = await prisma.jobApplication.findMany({
      where: {
        userId,
        updatedAt: { lte: cutoffDate },
        status: { notIn: ["REJECTED", "WITHDRAWN", "OFFER"] }
      },
      select: { id: true }
    });

    if (oldJobs.length === 0) {
      return { count: 0, message: "No old applications found to archive." };
    }

    const jobIds = oldJobs.map(job => job.id);
    
    await prisma.jobApplication.updateMany({
      where: { id: { in: jobIds }, userId },
      data: { status: "WITHDRAWN" } // Using withdrawn as archive status
    });

    return { 
      count: jobIds.length, 
      jobIds,
      message: `Successfully archived ${jobIds.length} applications older than ${olderThanDays} days.`
    };
  }

  async calculateJobMatchScore(userId: string, id: string) {
    const job = await this.getJobById(userId, id);
    
    // We would fetch the primary resume in a real application
    // and use AI to compare the resume text with the job role/description.
    
    // Mocked implementation:
    const baseScore = randInt(50, 89); // 50 to 90
    
    return {
      jobId: id,
      company: job.companyName,
      role: job.role,
      matchScore: baseScore,
      strengths: [
        "Your years of experience match the requirement",
        "You have the core technical skills requested"
      ],
      weaknesses: [
        "Missing some domain-specific knowledge",
        "Could highlight leadership experience more"
      ],
      recommendation: baseScore > 80 
        ? "Strong match! Submit your application as soon as possible." 
        : "Good match, but consider tailoring your resume to address the missing skills."
    };
  }

  async generateCoverLetterDraft(userId: string, id: string) {
    const job = await this.getJobById(userId, id);
    const user = await requireUser(userId);

    // Fetch primary resume for context
    const resume = await prisma.resume.findFirst({
      where: { userId, isPrimary: true }
    });

    const company = job.companyName || "the hiring team";
    const role = job.role || "the open role";
    const userName = user.name || "A Passionate Professional";

    let skillsText = "my relevant experience and technical skills";
    if (resume) {
      skillsText = "the background detailed in my attached resume";
    }

    const draft = `Dear Hiring Manager,

I am writing to express my strong interest in the ${role} position at ${company}. With ${skillsText}, I am confident in my ability to make an immediate impact on your team.

Throughout my career, I have consistently demonstrated a commitment to delivering high-quality results. The opportunity to contribute to ${company}'s mission aligns perfectly with my professional goals and expertise.

Thank you for your time and consideration. I have attached my resume for your review and would welcome the chance to discuss how my background, skills, and certifications will be a great fit for this role.

Sincerely,
${userName}`;

    return {
      jobId: id,
      company: job.companyName,
      role: job.role,
      draft,
      generatedAt: new Date().toISOString(),
      message: "Cover letter draft generated successfully. Please review and customize before sending."
    };
  }

  async compareJobOfferWithMarket(userId: string, id: string) {
    const job = await this.getJobById(userId, id);
    
    if (job.status !== "OFFER") {
      throw ApiError.badRequest("Can only compare market data for jobs in the OFFER stage.");
    }
    
    // Mock the market data logic
    const roleLower = (job.role || "software engineer").toLowerCase();
    
    let marketAverage = 110000;
    let highEnd = 145000;
    
    if (roleLower.includes("senior")) {
      marketAverage = 150000;
      highEnd = 190000;
    } else if (roleLower.includes("manager")) {
      marketAverage = 160000;
      highEnd = 210000;
    }
    
    // Attempt basic parsing of salary range if it exists
    let offerValue = 0;
    if (job.salaryRange) {
      const figures = parseSalaryFigures(job.salaryRange);
      if (figures.length > 0) {
        offerValue = figures[figures.length - 1];
      }
    }
    
    if (offerValue === 0) {
       offerValue = marketAverage; // Fallback if no offer parsed
    }
    
    const percentageDifference = Math.round(((offerValue - marketAverage) / marketAverage) * 100);
    const comparisonMessage = percentageDifference > 0 
      ? `Your offer is approximately ${percentageDifference}% above the market average for this role.`
      : percentageDifference < 0 
        ? `Your offer is approximately ${Math.abs(percentageDifference)}% below the market average. Consider negotiating.`
        : `Your offer is right at the market average.`;

    return {
      jobId: id,
      company: job.companyName,
      role: job.role,
      offerValue: `$${offerValue.toLocaleString()}`,
      marketAverage: `$${marketAverage.toLocaleString()}`,
      marketHighEnd: `$${highEnd.toLocaleString()}`,
      percentageDifference,
      comparisonMessage
    };
  }

  async getMatchScoreExplainability(userId: string, id: string) {
    const job = await this.getJobById(userId, id);
    
    // We already have calculateJobMatchScore but this goes deeper into exactly WHY the score is what it is
    
    // Mocking the detailed explanation
    const score = randInt(50, 89); // 50 to 90
    
    return {
      jobId: id,
      companyName: job.companyName,
      role: job.role,
      overallScore: score,
      breakdown: {
        skillsMatch: score + randInt(0, 9) - 5,
        experienceMatch: score + randInt(0, 14) - 5,
        educationMatch: 100, // Usually high
        keywordDensity: randInt(30, 89)
      },
      missingKeywords: [
        "GraphQL", "Kubernetes", "Microservices"
      ].slice(0, randInt(1, 3)),
      matchedKeywords: [
        "React", "Node.js", "TypeScript", "REST APIs", "Agile"
      ].slice(0, randInt(2, 6)),
      advice: "Your foundational skills are a great match, but you may want to explicitly mention any experience you have with the missing keywords in your resume or cover letter."
    };
  }

  async getJobSalaryInsights(userId: string, id: string) {
    const job = await this.getJobById(userId, id);
    
    const salaryBounds = job.salaryRange
      ? parseSalaryBounds(job.salaryRange)
      : null;
    // A range with no parseable figures (e.g. "Competitive") must not fall
    // through as a zero-dollar offer rated "Below Market".
    const hasSalaryInfo = salaryBounds !== null;
    const lowEnd = salaryBounds?.min ?? 0;
    const highEnd = salaryBounds?.max ?? 0;
    
    // Market average logic based on role
    const roleLower = (job.role || "").toLowerCase();
    let marketAverage = 100000;
    if (roleLower.includes("senior")) marketAverage = 150000;
    else if (roleLower.includes("junior")) marketAverage = 80000;
    else if (roleLower.includes("staff")) marketAverage = 200000;
    
    const offerAverage = hasSalaryInfo ? (lowEnd + highEnd) / 2 : 0;
    
    let evaluation = "Unknown";
    if (hasSalaryInfo) {
       if (offerAverage >= marketAverage * 1.1) evaluation = "Above Market";
       else if (offerAverage <= marketAverage * 0.9) evaluation = "Below Market";
       else evaluation = "Market Rate";
    }
    
    return {
      jobId: id,
      company: job.companyName,
      role: job.role,
      hasSalaryInfo,
      providedRange: job.salaryRange?.trim() || "Not provided",
      marketAverage: `$${marketAverage.toLocaleString()}`,
      evaluation,
      message: hasSalaryInfo 
        ? `This role is paying ${evaluation.toLowerCase()}.` 
        : "No salary data provided to evaluate."
    };
  }

  async getJobMarketTrends(userId: string, id: string) {
    const job = await this.getJobById(userId, id);
    
    // Mock generating market trend data based on the role
    const role = job.role || "Software Engineer";
    const demandTrend = ["High", "Medium", "Very High"][randInt(0, 2)];
    
    // Generate some mock history data (e.g. past 6 months of postings)
    const monthlyPostings = [
      { month: "Jan", count: 1200 },
      { month: "Feb", count: 1350 },
      { month: "Mar", count: 1500 },
      { month: "Apr", count: 1400 },
      { month: "May", count: 1600 },
      { month: "Jun", count: 1750 },
    ];

    const topLocations = [
      "San Francisco, CA",
      "New York, NY",
      "Austin, TX",
      "Remote"
    ];

    return {
      jobId: id,
      role,
      company: job.companyName,
      demandTrend,
      monthlyPostings,
      topLocations,
      message: `Market demand for ${role} is currently ${demandTrend}.`
    };
  }

  async getJobSalaryEstimates(userId: string, role: string) {
    const cleanRole = typeof role === "string" ? role.trim() : "";
    if (!cleanRole) {
      throw ApiError.badRequest("Role is required to fetch salary estimates.");
    }

    // Mock retrieving salary estimates based on role
    const roleLower = cleanRole.toLowerCase();
    let baseSalary = 100000;
    if (roleLower.includes("senior")) {
      baseSalary = 150000;
    } else if (roleLower.includes("lead") || roleLower.includes("manager")) {
      baseSalary = 180000;
    } else if (roleLower.includes("junior") || roleLower.includes("entry")) {
      baseSalary = 80000;
    }

    const minSalary = baseSalary * 0.85;
    const maxSalary = baseSalary * 1.25;

    return {
      role: cleanRole,
      userId,
      estimatedRange: {
        min: `$${minSalary.toLocaleString()}`,
        median: `$${baseSalary.toLocaleString()}`,
        max: `$${maxSalary.toLocaleString()}`
      },
      confidence: "High",
      dataSource: "Aggregated market data from similar roles",
      message: `The median estimated salary for ${cleanRole} is $${baseSalary.toLocaleString()}`
    };
  }

  async getJobApplicationInsights(userId: string, id: string) {
    const job = await this.getJobById(userId, id);
    
    // Generate some mocked personalized insights based on the job data
    const isBigTech = ["google", "meta", "apple", "amazon", "netflix", "microsoft"].includes((job.companyName || "").toLowerCase());
    const isStartup = !isBigTech && (job.companyName || "").length < 8; // Naive mock check

    const insights = [];
    if (isBigTech) {
      insights.push("This company often heavily relies on data structures and algorithms in their technical screens. Double down on LeetCode.");
      insights.push("The hiring process can take 4-8 weeks. Be prepared for a marathon, not a sprint.");
    } else if (isStartup) {
      insights.push("Startups value ownership and impact. Be ready to discuss times you wore multiple hats.");
      insights.push("The interview process might move very quickly. Have your references ready.");
    } else {
      insights.push("Review their recent press releases to show you understand their current market position.");
    }

    if (job.status === "APPLIED") {
      insights.push("It has been a few days since you applied. It might be time to find a recruiter on LinkedIn and send a direct message.");
    }

    return {
      jobId: id,
      companyName: job.companyName,
      role: job.role,
      personalizedInsights: insights,
      generatedAt: new Date().toISOString(),
      message: "AI-driven insights generated for this specific application."
    };
  }

  async generateInterviewQuestions(userId: string, id: string) {
    const job = await this.getJobById(userId, id);
    const role = (job.role || "Professional").toLowerCase();
    
    let questions = [
      "Tell me about a time you faced a difficult challenge at work and how you overcame it.",
      "Why are you interested in joining our team?",
      "Where do you see your career progressing in the next 3-5 years?"
    ];

    if (role.includes("manager") || role.includes("lead")) {
      questions = [
        ...questions,
        "How do you handle underperforming team members?",
        "Describe your approach to prioritizing multiple critical projects.",
        "How do you foster a positive and inclusive team culture?"
      ];
    } else if (role.includes("engineer") || role.includes("developer")) {
      questions = [
        ...questions,
        "Can you describe a complex system you designed or helped architect?",
        "How do you ensure code quality and maintainability in your projects?",
        "Explain a difficult bug you tracked down and fixed."
      ];
    }

    return {
      jobId: id,
      role: job.role,
      companyName: job.companyName,
      questions,
      message: "Mock interview questions generated successfully based on your role."
    };
  }

  async detectJobRedFlags(userId: string, id: string, jobDescriptionText: string) {
    const job = await this.getJobById(userId, id);

    if (!jobDescriptionText || jobDescriptionText.trim().length < 50) {
      throw ApiError.badRequest("Job description text is too short to analyze.");
    }

    const lowerJd = jobDescriptionText.toLowerCase();
    const flags = [];

    // Common phrases that might indicate a toxic workplace or poor role scoping
    if (lowerJd.includes("wear many hats") || lowerJd.includes("wear multiple hats")) {
      flags.push({ severity: "Medium", issue: "Vague Role Boundaries", description: "The phrase 'wear many hats' often indicates a lack of clear role definition and potential overwork." });
    }
    if (lowerJd.includes("fast-paced environment") && lowerJd.includes("under pressure")) {
      flags.push({ severity: "High", issue: "High Stress Potential", description: "Mention of a 'fast-paced environment' combined with working 'under pressure' can be a code word for chaotic management and poor work-life balance." });
    }
    if (lowerJd.includes("family") && lowerJd.includes("work hard play hard")) {
      flags.push({ severity: "Medium", issue: "Culture Masking", description: "'We are a family' and 'work hard play hard' are sometimes used to justify lack of boundaries or mandatory unpaid overtime." });
    }
    if (lowerJd.includes("rockstar") || lowerJd.includes("ninja") || lowerJd.includes("guru")) {
      flags.push({ severity: "Low", issue: "Unrealistic Expectations", description: "Terms like 'rockstar' or 'ninja' can imply they expect the output of multiple people from one employee, or lack professional maturity." });
    }
    
    // Check salary if provided in the app
    const salaryRangeLower = (job.salaryRange || "").toLowerCase();
    if (salaryRangeLower.includes("competitive") || salaryRangeLower.includes("doe")) {
       flags.push({ severity: "Low", issue: "Opaque Compensation", description: "The stated salary range is vague ('Competitive' or 'DOE'), which may indicate a lower-than-market offer." });
    }

    return {
      jobId: id,
      companyName: job.companyName,
      role: job.role,
      flagsDetected: flags,
      totalFlags: flags.length,
      overallAssessment: flags.length > 2 ? "Proceed with caution. Several potential red flags detected." : flags.length > 0 ? "A few things to keep an eye on during the interview process." : "No major textual red flags detected in the description.",
      generatedAt: new Date().toISOString()
    };
  }

  async evaluateApplicationQuality(userId: string, id: string) {
    const job = await prisma.jobApplication.findUnique({
      where: { id },
      include: { coverLetters: true }
    });

    if (!job || job.userId !== userId) {
      throw ApiError.notFound("Job application not found");
    }

    let score = 50; // Base score
    const factors = [];

    if (job.resumeId) {
      score += 20;
      factors.push("+ Tailored Resume Included");
    } else {
      factors.push("- Missing linked resume");
    }

    if (job.coverLetters && job.coverLetters.length > 0) {
      score += 15;
      factors.push("+ Cover Letter Included");
    }

    if (job.notes && job.notes.toLowerCase().includes("follow up")) {
      score += 15;
      factors.push("+ Followed up appropriately");
    } else if (job.status !== "APPLIED") {
      factors.push("- No documented follow-up after initial application");
    }

    const finalScore = Math.min(score, 100);

    return {
      jobId: id,
      qualityScore: finalScore,
      rating: finalScore >= 80 ? "Excellent" : finalScore >= 60 ? "Good" : "Needs Improvement",
      factors,
      message: "Application quality evaluated."
    };
  }

  async checkApplicationUrgency(userId: string, id: string) {
    const job = await prisma.jobApplication.findUnique({
      where: { id },
    });

    if (!job || job.userId !== userId) {
      throw ApiError.notFound("Job application not found");
    }

    const lastInteractionDate = job.updatedAt ?? job.createdAt;
    const daysSinceLastInteraction = (Date.now() - lastInteractionDate.getTime()) / MS_PER_DAY;

    let urgencyLevel = "Low";
    let recommendedAction = "Wait for a response.";

    if (job.status === "OFFER") {
      urgencyLevel = "Critical";
      recommendedAction = "Review and respond to the offer before the deadline.";
    } else if (job.status === "INTERVIEW" && daysSinceLastInteraction > 3) {
      urgencyLevel = "High";
      recommendedAction = "Send a thank-you note or follow up on interview feedback.";
    } else if (job.status === "APPLIED" && daysSinceLastInteraction > 10) {
      urgencyLevel = "Medium";
      recommendedAction = "Follow up on your initial application to show continued interest.";
    } else if (job.status === "REJECTED") {
      urgencyLevel = "None";
      recommendedAction = "No further action needed. Keep applying to other roles!";
    }

    return {
      jobId: id,
      company: job.companyName,
      status: job.status,
      daysSinceLastInteraction: Math.round(daysSinceLastInteraction),
      urgencyLevel,
      recommendedAction,
      generatedAt: new Date().toISOString()
    };
  }

  async generateFollowUpEmailDraft(userId: string, id: string) {
    const job = await prisma.jobApplication.findUnique({
      where: { id }
    });

    if (!job || job.userId !== userId) {
      throw ApiError.notFound("Job application not found");
    }

    let subject = "";
    let body = "";

    if (job.status === "APPLIED") {
      subject = `Following up on my application for ${job.role} at ${job.companyName}`;
      body = `Dear Hiring Team,\n\nI recently applied for the ${job.role} position and wanted to express my continued interest. I believe my skills strongly align with your requirements.\n\nThank you for your time,\n[Your Name]`;
    } else if (job.status === "INTERVIEW") {
      subject = `Thank you - Interview for ${job.role} at ${job.companyName}`;
      body = `Dear Interviewer,\n\nThank you for taking the time to speak with me about the ${job.role} position. I really enjoyed learning more about ${job.companyName} and am very excited about the opportunity.\n\nBest regards,\n[Your Name]`;
    } else {
      subject = `Checking in regarding the ${job.role} position`;
      body = `Hi Team,\n\nI'm checking in on the status of my application for the ${job.role} role. Let me know if you need any further information from my end.\n\nBest,\n[Your Name]`;
    }

    return {
      jobId: id,
      company: job.companyName,
      status: job.status,
      draft: {
        subject,
        body
      },
      message: "Follow-up email draft generated successfully.",
      generatedAt: new Date().toISOString()
    };
  }

  async checkApplicationCompleteness(userId: string, id: string) {
    const job = await prisma.jobApplication.findUnique({
      where: { id }
    });

    if (!job || job.userId !== userId) {
      throw ApiError.notFound("Job application not found");
    }

    const missingFields: string[] = [];
    const suggestions: string[] = [];

    if (!job.jobUrl) {
      missingFields.push("Job URL");
      suggestions.push("Add the original job posting URL for future reference.");
    }

    if (!job.location) {
      missingFields.push("Location");
      suggestions.push("Specify the job location (e.g., Remote, City, State).");
    }

    if (!job.salaryRange) {
      missingFields.push("Salary Information");
      suggestions.push("Note the expected or posted salary range to aid in future negotiations.");
    }

    const completenessScore = 100 - (missingFields.length * 20);

    return {
      jobId: id,
      company: job.companyName,
      completenessScore: Math.max(0, completenessScore),
      isComplete: missingFields.length === 0,
      missingFields,
      suggestions,
      generatedAt: new Date().toISOString()
    };
  }

  async generateInterviewFeedbackDraft(userId: string, id: string) {
    const job = await prisma.jobApplication.findUnique({
      where: { id }
    });

    if (!job || job.userId !== userId) {
      throw ApiError.notFound("Job application not found");
    }

    if (job.status !== "REJECTED") {
      throw ApiError.badRequest("Feedback drafts are typically used for rejected applications.");
    }

    const subject = `Feedback Request - ${job.role} position at ${job.companyName}`;
    const body = `Dear [Interviewer/Recruiter Name],\n\nThank you again for the opportunity to interview for the ${job.role} position. While I'm disappointed not to be moving forward, I truly enjoyed learning more about ${job.companyName} and the team.\n\nI am always looking to improve, and I would greatly appreciate any feedback you could share regarding my interview or application. Even a brief note on areas where I could strengthen my skills would be incredibly helpful for my continued professional growth.\n\nThank you again for your time and consideration.\n\nBest regards,\n[Your Name]`;

    return {
      jobId: id,
      company: job.companyName,
      status: job.status,
      draft: {
        subject,
        body
      },
      message: "Feedback request draft generated successfully.",
      generatedAt: new Date().toISOString()
    };
  }

  async checkApplicationDuplication(userId: string, companyName: string, role: string) {
    const cleanCompanyName = typeof companyName === "string" ? companyName.trim() : "";
    const cleanRole = typeof role === "string" ? role.trim() : "";
    if (!cleanCompanyName || !cleanRole) {
      throw ApiError.badRequest("Company name and role are required to check for duplicates.");
    }

    // Check for applications to the same company and role within the last 90 days
    const ninetyDaysAgo = daysAgo(90);

    // Only the newest duplicate's id/date/status and the total count are
    // returned, so count in the database and load one narrow row instead of
    // transferring every full duplicate row (including the notes Text column).
    const duplicateWhere: Prisma.JobApplicationWhereInput = {
      userId,
      companyName: {
        equals: cleanCompanyName,
        mode: 'insensitive'
      },
      role: {
        equals: cleanRole,
        mode: 'insensitive'
      },
      createdAt: {
        gte: ninetyDaysAgo
      }
    };
    const [duplicateCount, recentDuplicateRows] = await Promise.all([
      prisma.jobApplication.count({ where: duplicateWhere }),
      prisma.jobApplication.findMany({
        where: duplicateWhere,
        orderBy: {
          createdAt: 'desc'
        },
        take: 1,
        select: { id: true, createdAt: true, status: true }
      })
    ]);

    const hasDuplicate = duplicateCount > 0;
    const recentApp = recentDuplicateRows[0];
    let message = "No recent duplicate applications found. Safe to apply.";
    let warningLevel = "None";

    if (hasDuplicate && recentApp) {
      // Clamp clock-skewed future timestamps so the warning never says
      // "-1 days ago" while still surfacing the duplicate itself.
      const daysSince = Math.max(
        0,
        Math.floor((Date.now() - recentApp.createdAt.getTime()) / MS_PER_DAY),
      );
      
      message = `You already applied for ${cleanRole} at ${cleanCompanyName} ${daysSince} days ago (Status: ${recentApp.status}).`;
      warningLevel = daysSince < 30 ? "High" : "Medium";
    }

    return {
      userId,
      hasDuplicate,
      warningLevel,
      duplicateApplicationsCount: duplicateCount,
      recentDuplicate: hasDuplicate && recentApp ? {
        id: recentApp.id,
        appliedAt: recentApp.createdAt,
        status: recentApp.status
      } : null,
      message,
      checkedAt: new Date().toISOString()
    };
  }

  async checkApplicationActivity(userId: string) {
    const oneWeekAgo = daysAgo(7);

    const recentApplications = await prisma.jobApplication.count({
      where: {
        userId,
        createdAt: {
          gte: oneWeekAgo
        }
      }
    });

    // Mock logic for determining activity level
    let activityLevel = "Low";
    let advice = "Try to apply to at least 5-10 jobs per week to maintain momentum.";

    if (recentApplications >= 15) {
      activityLevel = "High";
      advice = "Great job! Make sure you are tailoring your resumes and not just mass-applying.";
    } else if (recentApplications >= 5) {
      activityLevel = "Medium";
      advice = "Good steady pace. Keep tracking your application responses.";
    }

    return {
      userId,
      applicationsLast7Days: recentApplications,
      activityLevel,
      advice,
      checkedAt: new Date().toISOString()
    };
  }

  async checkApplicationCompletionStatus(userId: string, applicationId: string) {
    const application = await prisma.jobApplication.findUnique({
      where: { id: applicationId }
    });

    if (!application || application.userId !== userId) {
      throw ApiError.notFound("Application not found");
    }

    const missingFields: string[] = [];

    if (!application.role) missingFields.push("Role Title");
    if (!application.companyName) missingFields.push("Company Name");
    if (!application.status) missingFields.push("Status");
    
    // Check the optional tracking fields that actually exist on the record so
    // repeated requests return the same completion status.
    if (!application.salaryRange) missingFields.push("Salary Expectation");
    if (!application.location) missingFields.push("Location");

    const isComplete = missingFields.length === 0;

    return {
      applicationId: application.id,
      isComplete,
      missingFields,
      message: isComplete 
        ? "Your application tracking record is fully complete!" 
        : `Your application is missing ${missingFields.length} important fields for tracking.`,
      checkedAt: new Date().toISOString()
    };
  }

  async suggestResumeCustomization(userId: string, applicationId: string) {
    const application = await prisma.jobApplication.findUnique({
      where: { id: applicationId }
    });

    if (!application || application.userId !== userId) {
      throw ApiError.notFound("Application not found");
    }

    // Mock customization suggestions based on role
    const role = application.role ? application.role.toLowerCase() : "the job";
    const suggestions = [
      `Highlight any direct experience you have related to ${role}.`,
      `Ensure your summary explicitly states your interest in ${role} roles.`,
      `If applying at ${application.companyName || 'this company'}, try to align your bullet points with their core values.`
    ];

    return {
      applicationId: application.id,
      role: application.role,
      company: application.companyName,
      suggestions,
      message: "Resume customization suggestions generated.",
      suggestedAt: new Date().toISOString()
    };
  }

  async evaluateJobFit(userId: string, applicationId: string) {
    const application = await prisma.jobApplication.findUnique({
      where: { id: applicationId }
    });

    if (!application || application.userId !== userId) {
      throw ApiError.notFound("Application not found");
    }

    // Mock fit score logic based on application status and provided fields
    let fitScore = 50; 
    
    if (application.role && application.companyName) fitScore += 15;
    if (application.salaryRange) fitScore += 10;
    if (application.status === 'INTERVIEW') fitScore += 20;

    return {
      applicationId: application.id,
      role: application.role,
      fitScore,
      message: fitScore > 75 
        ? "This role looks like a strong fit based on your provided details." 
        : "This role seems like a moderate fit. Ensure you highlight relevant skills.",
      evaluatedAt: new Date().toISOString()
    };
  }

  async checkSalaryCompetitiveness(userId: string, applicationId: string, offeredSalary: number) {
    const application = await prisma.jobApplication.findUnique({
      where: { id: applicationId }
    });

    if (!application || application.userId !== userId) {
      throw ApiError.notFound("Application not found");
    }

    if (typeof offeredSalary !== "number" || !Number.isFinite(offeredSalary) || offeredSalary <= 0) {
      throw ApiError.badRequest("A positive offeredSalary number is required.");
    }

    // Deterministic mock market band derived from the role + location so the
    // same application always reports the same benchmark.
    const seedSource = `${application.role}|${application.location ?? ""}`;
    let hash = 0;
    for (const ch of seedSource) {
      hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
    }
    const marketMedian = 60000 + (hash % 60000);
    const lowBand = Math.round(marketMedian * 0.85);
    const highBand = Math.round(marketMedian * 1.15);

    let verdict: "below-market" | "at-market" | "above-market";
    if (offeredSalary < lowBand) verdict = "below-market";
    else if (offeredSalary > highBand) verdict = "above-market";
    else verdict = "at-market";

    const gapPercent = Math.round(((offeredSalary - marketMedian) / marketMedian) * 100);

    return {
      applicationId: application.id,
      role: application.role,
      offeredSalary,
      marketMedian,
      marketBand: { low: lowBand, high: highBand },
      gapPercent,
      verdict,
      message: verdict === "below-market"
        ? `The offer is ${Math.abs(gapPercent)}% under the mock market median — consider negotiating.`
        : verdict === "above-market"
          ? `The offer is ${gapPercent}% over the mock market median — strong offer.`
          : `The offer sits within the typical market band.`,
      checkedAt: new Date().toISOString()
    };
  }

  async estimateListingExpiry(userId: string, applicationId: string) {
    const application = await prisma.jobApplication.findUnique({
      where: { id: applicationId }
    });

    if (!application || application.userId !== userId) {
      throw ApiError.notFound("Application not found");
    }

    const daysSinceApplied = elapsedDays(application.appliedDate);
    const isTerminal =
      application.status === $Enums.ApplicationStatus.REJECTED ||
      application.status === $Enums.ApplicationStatus.OFFER ||
      application.status === $Enums.ApplicationStatus.WITHDRAWN;

    // Typical listing lifecycle: ~30 days open, responses land within 21 days.
    const estimatedExpiry = new Date(application.appliedDate.getTime() + 30 * MS_PER_DAY);
    const likelyExpired = !isTerminal && daysSinceApplied > 30;
    const silenceRisk = isTerminal
      ? "low"
      : daysSinceApplied > 21
        ? "high"
        : daysSinceApplied > 14
          ? "medium"
          : "low";

    return {
      applicationId: application.id,
      role: application.role,
      company: application.companyName,
      daysSinceApplied,
      estimatedListingExpiry: estimatedExpiry.toISOString(),
      likelyExpired,
      silenceRisk,
      recommendation: isTerminal
        ? "Application already reached a final state — no expiry tracking needed."
        : likelyExpired
          ? "Listing has likely closed; if no response, mark it rejected and move on."
          : silenceRisk === "high"
            ? "Send a follow-up — 3 weeks of silence rarely turns into an interview."
            : "Still within the typical response window; hold tight.",
      checkedAt: new Date().toISOString()
    };
  }

  async getDemandedSkillsReport(userId: string, limit: number = 15) {
    if (!Number.isInteger(limit) || limit < 1) {
      throw ApiError.badRequest("limit must be a positive integer.");
    }

    // Count the total in the database and bound the scan: tallying every
    // completed analysis in memory is unbounded for heavy users, while the
    // report only needs the most recent analyses.
    const [analysesConsidered, analyses] = await Promise.all([
      prisma.jobAnalysis.count({ where: { userId, status: $Enums.AnalysisStatus.COMPLETED } }),
      prisma.jobAnalysis.findMany({
        where: { userId, status: $Enums.AnalysisStatus.COMPLETED },
        select: { id: true, requiredSkills: true, preferredSkills: true },
        orderBy: { analyzedAt: "desc" },
        take: 500
      })
    ]);

    const tally = new Map<string, { required: number; preferred: number }>();
    for (const analysis of analyses) {
      for (const skill of stringList(analysis.requiredSkills)) {
        const key = skill.toLowerCase();
        const entry = tally.get(key) ?? { required: 0, preferred: 0 };
        entry.required += 1;
        tally.set(key, entry);
      }
      for (const skill of stringList(analysis.preferredSkills)) {
        const key = skill.toLowerCase();
        const entry = tally.get(key) ?? { required: 0, preferred: 0 };
        entry.preferred += 1;
        tally.set(key, entry);
      }
    }

    const skills = Array.from(tally.entries())
      .map(([skill, counts]) => ({
        skill,
        jobCount: counts.required + counts.preferred,
        requiredIn: counts.required,
        preferredIn: counts.preferred,
      }))
      .sort((a, b) => b.jobCount - a.jobCount || a.skill.localeCompare(b.skill))
      .slice(0, limit);

    return {
      userId,
      analysesConsidered,
      topSkills: skills,
      message: skills.length === 0
        ? "Complete a job analysis first — there is no skill demand data yet."
        : `${skills[0].skill} tops your demand list across ${analysesConsidered} analyzed job(s).`,
      generatedAt: new Date().toISOString()
    };
  }

  async getFollowUpDigest(userId: string, quietDays = 7) {
    await requireUser(userId);

    if (!Number.isFinite(quietDays) || quietDays < 1) {
      throw ApiError.badRequest("quietDays must be a positive number.");
    }

    const cutoff = daysAgo(quietDays);
    // Bound the digest scan and count the total separately: a user with many
    // stale applications should not receive (or load) an unbounded draft list.
    const [applicationsNeedingFollowUp, stale] = await Promise.all([
      prisma.jobApplication.count({
        where: {
          userId,
          status: $Enums.ApplicationStatus.APPLIED,
          updatedAt: { lt: cutoff },
        }
      }),
      prisma.jobApplication.findMany({
        where: {
          userId,
          status: $Enums.ApplicationStatus.APPLIED,
          updatedAt: { lt: cutoff },
        },
        orderBy: { updatedAt: "asc" },
        take: 50
      })
    ]);

    const digest = stale.map((application) => {
      const waitingDays = elapsedDays(application.updatedAt);
      const draft = `Hi ${application.companyName} team — following up on my ${application.role} application (submitted ~${waitingDays} days ago). Still very interested; happy to share anything additional.`;
      return {
        applicationId: application.id,
        companyName: application.companyName,
        role: application.role,
        daysSinceUpdate: waitingDays,
        urgency: waitingDays >= quietDays * 3 ? "high" : waitingDays >= quietDays * 2 ? "medium" : "low",
        draftMessage: draft,
      };
    });

    return {
      userId,
      quietDaysThreshold: quietDays,
      applicationsNeedingFollowUp,
      digest,
      message: digest.length === 0
        ? `Nothing stale — every active application touched in the last ${quietDays} days.`
        : `${applicationsNeedingFollowUp} application(s) have gone quiet for ${quietDays}+ days. Top: ${digest[0].companyName} (${digest[0].daysSinceUpdate}d).`,
      generatedAt: new Date().toISOString()
    };
  }

  async detectDuplicateApplications(userId: string) {
    await requireUser(userId);

    // Bounded scan: pairwise grouping only needs a window of applications,
    // and the newest ones are the ones a user wants to consolidate. The
    // reverse restores oldest-first order for the earliest/latest fields.
    const applications = (
      await prisma.jobApplication.findMany({
        where: { userId },
        orderBy: { appliedDate: "desc" },
        // Pairwise grouping only needs identity fields; loading the full rows
        // (including the notes Text column) for every application is wasteful.
        select: { id: true, companyName: true, role: true, status: true, appliedDate: true },
        take: 1000,
      })
    ).reverse();

    const normalize = (value: string) =>
      value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    // Punctuation-only names normalize to an empty string; fall back to the
    // lowercased raw value so distinct symbols ("+" vs "*") are not merged.
    const normalizeKeyPart = (value: string) => {
      const normalized = normalize(value);
      return normalized.length > 0 ? normalized : value.trim().toLowerCase();
    };

    const groups = new Map<string, typeof applications>();
    for (const application of applications) {
      const key = `${normalizeKeyPart(application.companyName)}|${normalizeKeyPart(application.role)}`;
      const bucket = groups.get(key);
      if (bucket) bucket.push(application);
      else groups.set(key, [application]);
    }

    const duplicates: Array<{
      companyName: string;
      role: string;
      applicationIds: string[];
      statuses: string[];
      earliestApplied: string | null;
      latestApplied: string | null;
    }> = [];

    for (const bucket of groups.values()) {
      if (bucket.length < 2) continue;
      duplicates.push({
        companyName: bucket[0].companyName,
        role: bucket[0].role,
        applicationIds: bucket.map((a) => a.id),
        statuses: bucket.map((a) => a.status),
        earliestApplied: bucket[0].appliedDate?.toISOString() ?? null,
        latestApplied: bucket[bucket.length - 1].appliedDate?.toISOString() ?? null,
      });
    }

    return {
      userId,
      applicationsScanned: applications.length,
      duplicateGroups: duplicates.length,
      duplicates,
      message: duplicates.length === 0
        ? "No repeated company+role submissions found."
        : `${duplicates.length} company/role pair(s) submitted more than once — consolidate the older entries or withdraw them.`,
      scannedAt: new Date().toISOString()
    };
  }

  async getRecentSalaryInsights(userId: string) {
    // Bounded, newest-first scan: the report is explicitly about recent
    // activity, and an unbounded findMany would load the whole pipeline
    // (including salary strings) on every request.
    const jobs = await prisma.jobApplication.findMany({
      where: { userId },
      select: { salaryRange: true, role: true, companyName: true, status: true },
      orderBy: { createdAt: "desc" },
      take: 1000,
    });

    const hasDocumentedSalary = (salaryRange: string | null): salaryRange is string =>
      typeof salaryRange === "string" && salaryRange.trim().length > 0;
    const documentedJobs = jobs.filter((j) => hasDocumentedSalary(j.salaryRange));
    const offerJobsWithSalary = jobs.filter(
      (j) => j.status === "OFFER" && hasDocumentedSalary(j.salaryRange),
    );

    return {
      userId,
      totalApplications: jobs.length,
      salaryDocumentedCount: documentedJobs.length,
      coveragePercent: jobs.length > 0 ? Math.round((documentedJobs.length / jobs.length) * 100) : 0,
      recentOffersWithSalary: offerJobsWithSalary.map((j) => ({
        company: j.companyName,
        role: j.role,
        compensation: j.salaryRange,
      })),
      advice: documentedJobs.length < 3
        ? "Adding compensation figures to your job applications will help benchmark market value and negotiate effectively."
        : "Good salary transparency recorded across your pipeline.",
    };
  }
}
