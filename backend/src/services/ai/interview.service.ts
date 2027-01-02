import prisma from "../../config/prisma";
import { AnalysisStatus, Prisma } from "@prisma/client";
import { generateStructuredResponse, toRawResponseJson } from "./gemini.client";
import { buildInterviewQuestionsPrompt } from "./prompts/interview.prompt";
import {
  JSON_ONLY_RULES,
  UNTRUSTED_INPUT_GUARD,
  wrapUntrusted,
} from "./prompts/prompt-guards";
import { interviewQuestionsSchema, InterviewQuestionsOutput } from "./schemas/interview.schema";
import { ApiError } from "../../utils/ApiError";
import { readTextFileSafely } from "../../utils/fs";
import { requireOwnedJob } from "../../utils/job";
import { countWords } from "../../utils/text";
import { z } from "zod";

/**
 * Service for orchestrating AI-driven interview simulation sessions.
 * Manages question generation, answer evaluation, and scoring.
 */
export class InterviewService {
  private async requireInterviewJob(
    userId: string,
    jobId: string,
    withResume: true
  ): Promise<Prisma.JobApplicationGetPayload<{ include: { resume: true } }>>;
  private async requireInterviewJob(
    userId: string,
    jobId: string,
    withResume?: false
  ): Promise<Prisma.JobApplicationGetPayload<{}>>;
  private async requireInterviewJob(userId: string, jobId: string, withResume = false) {
    if (withResume) {
      return (await requireOwnedJob(
        userId,
        jobId,
        { resume: true },
        "Job not found",
      )) as Prisma.JobApplicationGetPayload<{ include: { resume: true } }>;
    }
    return (await requireOwnedJob(
      userId,
      jobId,
      undefined,
      "Job not found",
    )) as Prisma.JobApplicationGetPayload<{}>;
  }

  private async requireSession(
    userId: string,
    sessionId: string,
    include: { questions: { orderBy: { orderIndex: "asc" } } }
  ): Promise<Prisma.InterviewSessionGetPayload<{ include: { questions: { orderBy: { orderIndex: "asc" } } } }>>;
  private async requireSession(
    userId: string,
    sessionId: string,
    include: { questions: true }
  ): Promise<Prisma.InterviewSessionGetPayload<{ include: { questions: true } }>>;
  private async requireSession(
    userId: string,
    sessionId: string
  ): Promise<Prisma.InterviewSessionGetPayload<{}>>;
  private async requireSession(
    userId: string,
    sessionId: string,
    include?: { questions: true } | { questions: { orderBy: { orderIndex: "asc" } } }
  ) {
    const session = await prisma.interviewSession.findFirst({
      where: { id: sessionId, userId },
      include,
    });

    if (!session) throw ApiError.notFound("Interview session not found");

    return session as Prisma.InterviewSessionGetPayload<{
      include: { questions: { orderBy: { orderIndex: "asc" } } };
    }>;
  }

  /** Best-effort FAILED status update; never masks the original failure. */
  private async markSessionFailed(sessionId: string): Promise<void> {
    try {
      await prisma.interviewSession.update({
        where: { id: sessionId },
        data: { status: "FAILED" },
      });
    } catch {
      // Swallow cleanup errors so the caller still sees the original failure.
    }
  }

  async generateQuestions(userId: string, jobId: string) {
    const job = await this.requireInterviewJob(userId, jobId, true);

    let resumeText: string | undefined;
    if (job.resume) {
      resumeText = await readTextFileSafely(job.resume.filePath, undefined);
    }

    const session = await prisma.interviewSession.create({
      data: {
        userId,
        jobId,
        status: "PROCESSING",
        jobDescription: job.notes || "",
      },
    });

    const prompt = buildInterviewQuestionsPrompt(
      `${job.role} at ${job.companyName}\n\nDescription: ${job.notes || "No description provided."}\n\nLocation: ${job.location || "Remote"}\nSalary: ${job.salaryRange || "Not specified"}`,
      resumeText
    );

    let response;
    try {
      response = await generateStructuredResponse(prompt, interviewQuestionsSchema);
    } catch {
      // An unexpected client failure must not leave the session stuck in
      // PROCESSING forever; mark it failed before surfacing a clean 500.
      await this.markSessionFailed(session.id);
      throw ApiError.internal("Interview generation was interrupted. Please try again.");
    }

    if (!response.success || !response.data) {
      await this.markSessionFailed(session.id);
      throw ApiError.internal(response.error || "Failed to generate questions");
    }

    const allQuestions = [
      ...response.data.hrQuestions.map((q, i) => ({ ...q, orderIndex: i })),
      ...response.data.technicalQuestions.map((q, i) => ({ ...q, orderIndex: i + 5 })),
      ...response.data.behavioralQuestions.map((q, i) => ({ ...q, orderIndex: i + 10 })),
      ...response.data.situationalQuestions.map((q, i) => ({ ...q, orderIndex: i + 15 })),
      ...response.data.followUpQuestions.map((q, i) => ({ ...q, orderIndex: i + 20 })),
    ];

    const totalQuestions = allQuestions.length;

    try {
      await prisma.interviewSession.update({
        where: { id: session.id },
        data: {
          status: "COMPLETED",
          hrQuestions: response.data.hrQuestions,
          technicalQuestions: response.data.technicalQuestions,
          behavioralQuestions: response.data.behavioralQuestions,
          followUpQuestions: response.data.followUpQuestions,
          totalQuestions,
          rawResponse: toRawResponseJson(response.rawResponse),
        },
      });

      // Bulk-insert all questions in one query instead of one create per question.
      await prisma.interviewQuestion.createMany({
        data: allQuestions.map((q) => ({
          sessionId: session.id,
          category: q.category,
          question: q.question,
          orderIndex: q.orderIndex,
        })),
      });
    } catch (error) {
      // Roll the session back to FAILED if persistence fails midway so it is
      // not reported as COMPLETED with missing questions.
      await this.markSessionFailed(session.id);
      if (error instanceof ApiError) throw error;
      throw ApiError.internal("Failed to save generated interview questions");
    }

    return prisma.interviewSession.findUnique({
      where: { id: session.id },
      include: { questions: { orderBy: { orderIndex: "asc" } } },
    });
  }

  async getSessions(userId: string) {
    return prisma.interviewSession.findMany({
      where: { userId },
      include: {
        job: { select: { id: true, companyName: true, role: true } },
        _count: { select: { questions: true } },
      },
      orderBy: { createdAt: "desc" },
      // Bound the history load like the other list endpoints; the sessions
      // screen shows the recent set, not the user's entire history.
      take: 100,
    });
  }

  async getSession(sessionId: string, userId: string) {
    const session = await this.requireSession(userId, sessionId, {
      questions: { orderBy: { orderIndex: "asc" } },
    });
    return session;
  }

  async submitAnswer(questionId: string, answer: string, userId: string) {
    const trimmedAnswer = answer?.trim() ?? "";
    if (trimmedAnswer.length === 0) {
      throw ApiError.badRequest("An answer is required before submitting.");
    }
    if (trimmedAnswer.length > 10000) {
      throw ApiError.badRequest("Answer must not exceed 10000 characters.");
    }

    const question = await prisma.interviewQuestion.findUnique({
      where: { id: questionId },
      include: { session: true },
    });

    if (!question || question.session.userId !== userId) {
      throw ApiError.notFound("Question not found");
    }

    const session = question.session;

    let score = trimmedAnswer.length > 50 ? 8 : trimmedAnswer.length > 20 ? 6 : 4;

    await prisma.interviewQuestion.update({
      where: { id: questionId },
      data: {
        answer: trimmedAnswer,
        score,
        answeredAt: new Date(),
      },
    });

    const answeredCount = await prisma.interviewQuestion.count({
      where: { sessionId: session.id, answeredAt: { not: null } },
    });

    await prisma.interviewSession.update({
      where: { id: session.id },
      data: {
        answeredQuestions: answeredCount,
        currentQuestionIndex: question.orderIndex + 1,
      },
    });

    let feedback = "Good answer. Consider providing more specific examples from your experience.";

    try {
      const feedbackSchema = z.object({
        feedback: z.string(),
        score: z.number().min(0).max(10),
        improvementTip: z.string(),
      });
      const feedbackResult = await generateStructuredResponse(
        `${UNTRUSTED_INPUT_GUARD}\n\nEvaluate this interview answer.\n\n` +
          `Question: ${wrapUntrusted("question", question.question)}\n\n` +
          `Answer: ${wrapUntrusted("candidate_answer", trimmedAnswer)}\n\n` +
          `Provide structured feedback. ${JSON_ONLY_RULES}`,
        feedbackSchema
      );
      if (feedbackResult.success && feedbackResult.data) {
        feedback = feedbackResult.data.feedback;
        score = feedbackResult.data.score;
        await prisma.interviewQuestion.update({
          where: { id: questionId },
          data: { feedback, score },
        });
      }
    } catch {
      // Use default feedback
    }

    return { feedback, score, answeredCount, totalQuestions: session.totalQuestions };
  }

  async completeSession(sessionId: string, userId: string) {
    const session = await this.requireSession(userId, sessionId, { questions: true });

    // Completing twice would stack duplicate result rows and skew the
    // performance summaries, so reject repeat completions explicitly.
    if (session.status === "COMPLETED") {
      throw ApiError.badRequest("This session has already been completed.");
    }

    const answered = session.questions.filter(q => q.answeredAt);
    const totalScore = answered.reduce((sum, q) => sum + (q.score || 0), 0);
    const overallScore = answered.length > 0 ? Math.round((totalScore / answered.length) * 10) : 0;

    const categoryTotals = answered.reduce<Record<string, { answered: number; total: number }>>((acc, q) => {
      const key = q.category.toLowerCase();
      const entry = (acc[key] ??= { answered: 0, total: 0 });
      entry.answered += 1;
      entry.total += q.score || 0;
      return acc;
    }, {});

    const categoryScores: Record<string, number> = {};
    for (const [key, { answered: catAnswered, total: catTotal }] of Object.entries(categoryTotals)) {
      categoryScores[key] = Math.round((catTotal / catAnswered) * 10);
    }

    const strengths: string[] = [];
    const improvements: string[] = [];
    for (const q of answered) {
      const score = q.score || 0;
      if (score >= 7) strengths.push(q.question.substring(0, 100));
      else if (score < 5) improvements.push(q.question.substring(0, 100));
    }

    const result = await prisma.interviewResult.create({
      data: {
        sessionId,
        overallScore,
        categoryScores,
        strengths,
        improvements,
        summary: `Completed ${answered.length}/${session.totalQuestions} questions. Overall score: ${overallScore}/100.`,
      },
    });

    await prisma.interviewSession.update({
      where: { id: sessionId },
      data: {
        status: "COMPLETED",
        score: overallScore,
        completedAt: new Date(),
      },
    });

    return result;
  }

  async getResult(sessionId: string, userId: string) {
    const session = await this.requireSession(userId, sessionId);

    const result = await prisma.interviewResult.findFirst({
      where: { sessionId },
    });
    if (!result) throw ApiError.notFound("Interview result not found");
    return result;
  }

  async resetSession(sessionId: string, userId: string) {
    const session = await this.requireSession(userId, sessionId);

    // Clear answers and feedbacks from all questions
    await prisma.interviewQuestion.updateMany({
      where: { sessionId },
      data: {
        answer: null,
        feedback: null,
        score: null,
        answeredAt: null,
      },
    });

    // Reset session progress — a reset session is retryable, so it goes back
    // to PENDING (was incorrectly marked COMPLETED, which blocked re-runs).
    const updatedSession = await prisma.interviewSession.update({
      where: { id: sessionId },
      data: {
        status: AnalysisStatus.PENDING,
        answeredQuestions: 0,
        currentQuestionIndex: 0,
        score: null,
        completedAt: null,
      },
    });

    // Remove any associated results if they exist
    await prisma.interviewResult.deleteMany({
      where: { sessionId },
    });

    return updatedSession;
  }

  async deleteSession(sessionId: string, userId: string) {
    const session = await this.requireSession(userId, sessionId);

    await prisma.interviewSession.delete({
      where: { id: sessionId },
    });

    return { deletedId: sessionId };
  }

  async archiveInterviewSession(sessionId: string, userId: string) {
    const session = await this.requireSession(userId, sessionId);

    // We use a prefix on jobDescription as a lightweight archive flag 
    // since status might be strictly constrained by Prisma enums.
    const prefix = "[ARCHIVED]";
    if (session.jobDescription?.startsWith(prefix)) {
      throw ApiError.badRequest("Session is already archived");
    }

    return prisma.interviewSession.update({
      where: { id: sessionId },
      data: {
        jobDescription: `${prefix} ${session.jobDescription || ''}`
      },
    });
  }

  async getInterviewTips(userId: string) {
    const recentSessions = await prisma.interviewSession.findMany({
      where: { userId, status: "COMPLETED" },
      orderBy: { completedAt: "desc" },
      take: 3,
    });

    if (recentSessions.length === 0) {
      return {
        generalTips: [
          "Use the STAR method (Situation, Task, Action, Result) for behavioral questions.",
          "Research the company's culture and recent news before the interview.",
          "Prepare 2-3 thoughtful questions to ask the interviewer at the end."
        ],
        personalizedAdvice: "Complete a mock interview session to get personalized feedback and tips based on your performance."
      };
    }

    const avgScore = recentSessions.reduce((acc, curr) => acc + (curr.score || 0), 0) / recentSessions.length;
    
    let personalizedAdvice = "You're doing great! Keep practicing to maintain your confidence.";
    if (avgScore < 50) {
      personalizedAdvice = "Focus on structuring your answers more clearly. Try writing down key points before speaking.";
    } else if (avgScore < 75) {
      personalizedAdvice = "Your technical knowledge is solid, but make sure to emphasize the impact of your actions in behavioral questions.";
    }

    return {
      generalTips: [
        "Use the STAR method (Situation, Task, Action, Result) for behavioral questions.",
        "Research the company's culture and recent news before the interview.",
        "Prepare 2-3 thoughtful questions to ask the interviewer at the end."
      ],
      personalizedAdvice,
      averageRecentScore: Math.round(avgScore)
    };
  }

  async getInterviewCategoryStats(userId: string) {
    const results = await prisma.interviewResult.findMany({
      where: { session: { userId } },
      orderBy: { createdAt: "desc" },
      take: 5
    });

    if (results.length === 0) {
      return {
        hr: 0, technical: 0, behavioral: 0, situational: 0, follow_up: 0,
        message: "No completed interviews found to calculate stats."
      };
    }

    const aggregated: Record<string, { sum: number, count: number }> = {
      hr: { sum: 0, count: 0 },
      technical: { sum: 0, count: 0 },
      behavioral: { sum: 0, count: 0 },
      situational: { sum: 0, count: 0 },
      follow_up: { sum: 0, count: 0 },
    };

    results.forEach(result => {
      const scores = result.categoryScores as Record<string, unknown> | null;
      if (scores) {
        Object.keys(aggregated).forEach(key => {
          if (typeof scores[key] === 'number') {
            aggregated[key].sum += scores[key] as number;
            aggregated[key].count += 1;
          }
        });
      }
    });

    const averageFor = (key: string) =>
      aggregated[key].count > 0 ? Math.round(aggregated[key].sum / aggregated[key].count) : 0;

    return {
      hr: averageFor("hr"),
      technical: averageFor("technical"),
      behavioral: averageFor("behavioral"),
      situational: averageFor("situational"),
      follow_up: averageFor("follow_up"),
      // Keep the response shape identical to the empty branch so clients
      // never have to special-case the populated state.
      message: `Category averages calculated from your ${results.length} most recent result(s).`,
    };
  }

  async getInterviewReadinessScore(userId: string) {
    const recentResults = await prisma.interviewResult.findMany({
      where: { session: { userId } },
      orderBy: { createdAt: "desc" },
      take: 3
    });
    
    if (recentResults.length === 0) {
      // Keep the response shape identical to the populated branch (including
      // recentTrend) so clients never have to special-case the empty state.
      return {
        readinessScore: 0,
        level: "Needs Practice",
        message: "Take your first mock interview to get a readiness score.",
        recentTrend: [] as number[],
      };
    }
    
    const averageScore = Math.round(recentResults.reduce((acc, curr) => acc + (curr.overallScore || 0), 0) / recentResults.length);
    
    let level = "Needs Practice";
    let message = "Keep practicing mock interviews to improve your confidence.";
    
    if (averageScore >= 85) {
      level = "Highly Ready";
      message = "You are acing your mock interviews! You are ready for the real thing.";
    } else if (averageScore >= 70) {
      level = "Ready";
      message = "You are well prepared, but reviewing technical details could push you to the top.";
    } else if (averageScore >= 50) {
      level = "Almost There";
      message = "You have a solid foundation. Focus on structuring your behavioral answers better.";
    }
    
    return {
      readinessScore: averageScore,
      level,
      message,
      recentTrend: recentResults.map(r => r.overallScore).reverse()
    };
  }

  async generateMockTechnicalAssessment(userId: string, jobId: string) {
    const job = await this.requireInterviewJob(userId, jobId);
    
    // Simulate generation of a take-home assignment based on the job role
    const roleUpper = job.role.toUpperCase();
    
    let assignment = {
      title: "Build a REST API",
      description: "Create a simple REST API with Node.js and Express that manages a to-do list. Include basic CRUD operations.",
      estimatedTime: "2-3 hours",
      skillsTested: ["Node.js", "Express", "RESTful Design"]
    };
    
    if (roleUpper.includes("FRONTEND") || roleUpper.includes("REACT")) {
      assignment = {
        title: "Build a Dynamic Dashboard",
        description: "Create a React dashboard that fetches data from a mock public API and displays it in a responsive grid or chart.",
        estimatedTime: "3-4 hours",
        skillsTested: ["React", "State Management", "CSS/Styling"]
      };
    } else if (roleUpper.includes("DATA") || roleUpper.includes("PYTHON")) {
      assignment = {
        title: "Data Cleaning Pipeline",
        description: "Write a Python script using Pandas to clean a provided dirty dataset, handle missing values, and output basic statistics.",
        estimatedTime: "2 hours",
        skillsTested: ["Python", "Pandas", "Data Cleaning"]
      };
    }
    
    return {
      jobId,
      role: job.role,
      company: job.companyName,
      assessment: assignment,
      generatedAt: new Date()
    };
  }

  async generateMockBehavioralAssessment(userId: string, jobId: string) {
    const job = await this.requireInterviewJob(userId, jobId);
    
    // Simulate generation of a behavioral assessment based on company culture/role
    const roleUpper = job.role.toUpperCase();
    
    const assessment = {
      title: "Behavioral & Cultural Fit Interview",
      description: "A focused session to evaluate alignment with company culture, conflict resolution, and leadership principles.",
      estimatedTime: "30-45 mins",
      focusAreas: ["Conflict Resolution", "Teamwork", "Adaptability"]
    };
    
    if (roleUpper.includes("LEAD") || roleUpper.includes("MANAGER")) {
      assessment.focusAreas = ["Leadership", "Stakeholder Management", "Strategic Vision"];
      assessment.description = "A focused session evaluating leadership approach, handling difficult team dynamics, and cross-functional collaboration.";
    }

    return {
      jobId,
      role: job.role,
      company: job.companyName,
      assessment,
      generatedAt: new Date()
    };
  }

  async generateMockSystemDesignAssessment(userId: string, jobId: string) {
    const job = await this.requireInterviewJob(userId, jobId);
    
    const roleUpper = job.role.toUpperCase();
    
    // Default assessment for non-senior or unknown roles
    let assessment = {
      title: "System Design Basics",
      description: "Design a scalable URL shortener (like bit.ly) handling 100M requests per day.",
      estimatedTime: "45-60 mins",
      focusAreas: ["API Design", "Database Schema", "Caching Strategy"]
    };
    
    if (roleUpper.includes("SENIOR") || roleUpper.includes("STAFF") || roleUpper.includes("ARCHITECT")) {
      assessment = {
        title: "Advanced System Design",
        description: "Design a global real-time chat application (like WhatsApp) with end-to-end encryption and media sharing.",
        estimatedTime: "60-90 mins",
        focusAreas: ["Microservices", "Data Partitioning", "WebSocket/Real-time", "Eventual Consistency"]
      };
    } else if (roleUpper.includes("DATA")) {
      assessment = {
        title: "Data Pipeline Design",
        description: "Design a real-time analytics pipeline for an e-commerce platform processing 10k events per second.",
        estimatedTime: "45-60 mins",
        focusAreas: ["Stream Processing", "Data Warehousing", "ETL Architecture"]
      };
    }

    return {
      jobId,
      role: job.role,
      company: job.companyName,
      assessment,
      generatedAt: new Date()
    };
  }

  async extractJobKeywords(userId: string, jobDescription: string) {
    if (!jobDescription || jobDescription.trim().length < 50) {
      throw ApiError.badRequest("Job description is too short to extract keywords.");
    }

    // Mock extracting hard and soft skills using AI
    const lowerDesc = jobDescription.toLowerCase();
    
    const hardSkills = [];
    const softSkills = [];
    
    // Mock basic hard skill extraction
    if (lowerDesc.includes("react")) hardSkills.push("React");
    if (lowerDesc.includes("node") || lowerDesc.includes("node.js")) hardSkills.push("Node.js");
    if (lowerDesc.includes("python")) hardSkills.push("Python");
    if (lowerDesc.includes("sql") || lowerDesc.includes("postgres") || lowerDesc.includes("mysql")) hardSkills.push("SQL");
    if (lowerDesc.includes("aws") || lowerDesc.includes("cloud")) hardSkills.push("AWS/Cloud");
    if (lowerDesc.includes("docker") || lowerDesc.includes("kubernetes")) hardSkills.push("Containerization");
    
    if (hardSkills.length === 0) hardSkills.push("System Architecture", "API Design", "Data Structures");

    // Mock soft skill extraction
    if (lowerDesc.includes("lead") || lowerDesc.includes("manage")) softSkills.push("Leadership", "Mentorship");
    if (lowerDesc.includes("team") || lowerDesc.includes("collaborat")) softSkills.push("Teamwork", "Cross-functional Collaboration");
    if (lowerDesc.includes("agile") || lowerDesc.includes("scrum")) softSkills.push("Agile Methodologies");
    
    if (softSkills.length === 0) softSkills.push("Communication", "Problem Solving", "Adaptability");

    return {
      hardSkills,
      softSkills,
      recommendedAction: "Ensure your resume explicitly mentions these exact keywords to pass ATS filters."
    };
  }

  async generateElevatorPitch(userId: string, jobId: string) {
    const job = await this.requireInterviewJob(userId, jobId, true);

    let resumeText = "";
    if (job.resume) {
      resumeText = await readTextFileSafely(job.resume.filePath, "");
    }

    // Mock AI generation of a pitch
    const company = job.companyName || "the company";
    const role = job.role || "this role";
    
    let pitch = `I am a passionate professional with a strong background that aligns perfectly with the ${role} position at ${company}. `;
    pitch += `Throughout my career, I've developed a proven track record of delivering high-quality results. `;
    pitch += `I am drawn to ${company} because of your innovative approach and industry reputation, and I am eager to bring my skills to your team.`;
    
    if (resumeText.length > 50) {
       pitch = `Based on my background, I have extensive experience relevant to the ${role} at ${company}. ` +
               `My previous work has prepared me to tackle the specific challenges your team faces. ` +
               `I am excited about the opportunity to leverage my expertise to drive success at ${company}.`;
    }

    return {
      jobId,
      company: job.companyName,
      role: job.role,
      pitch,
      tips: [
        "Keep it under 90 seconds.",
        "Practice delivering it with enthusiasm.",
        "Tailor the final sentence to the specific interviewer if possible."
      ]
    };
  }

  async adviseAnswerLength(userId: string, sessionId: string) {
    await this.requireSession(userId, sessionId);

    const questions = await prisma.interviewQuestion.findMany({
      where: { sessionId },
      orderBy: { orderIndex: "asc" },
    });

    const answered = questions.filter((q) => q.answer && q.answer.trim().length > 0);
    if (answered.length === 0) {
      throw ApiError.badRequest("Answer at least one question before requesting length advice.");
    }

    const perAnswer = answered.map((q) => {
      const words = countWords(q.answer as string);
      const verdict = words < 40 ? "too-short" : words > 250 ? "too-long" : "good";
      return {
        questionId: q.id,
        question: q.question,
        wordCount: words,
        verdict,
        tip: verdict === "too-short"
          ? "Expand with a concrete Situation, Task, Action, and Result."
          : verdict === "too-long"
            ? "Trim to the two strongest details — aim for roughly 60–90 seconds spoken."
            : "Length works well for a behavioral answer."
      };
    });

    const avgWords = Math.round(perAnswer.reduce((sum, a) => sum + a.wordCount, 0) / perAnswer.length);
    const spokenSeconds = Math.round((avgWords / 150) * 60);
    const issues = perAnswer.filter((a) => a.verdict !== "good").length;

    return {
      sessionId,
      answeredQuestions: perAnswer.length,
      averageWords: avgWords,
      averageSpokenSeconds: spokenSeconds,
      answersNeedingWork: issues,
      perAnswer,
      message: issues === 0
        ? `All ${perAnswer.length} answers sit in the 40–250 word sweet spot.`
        : `${issues} of ${perAnswer.length} answers are outside the recommended length range.`,
      advisedAt: new Date().toISOString()
    };
  }

  async getDifficultyCurve(userId: string, sessionId: string) {
    await this.requireSession(userId, sessionId);

    // Only the question text and order feed the curve; the answer and
    // feedback text columns stay in the database.
    const questions = await prisma.interviewQuestion.findMany({
      where: { sessionId },
      orderBy: { orderIndex: "asc" },
      select: { orderIndex: true, question: true },
    });

    if (questions.length === 0) {
      throw ApiError.badRequest("Session has no questions to rate.");
    }

    const hardCues = ["design", "trade-off", "tradeoff", "architect", "scale", "why did", "explain how", "complex"];
    const easyCues = ["what is", "what are", "define", "list", "introduce", "tell me about yourself"];

    const curve = questions.map((q) => {
      const text = q.question.toLowerCase();
      let level = 2; // medium
      if (hardCues.some((cue) => text.includes(cue)) || text.split(/\s+/).length > 25) level = 3;
      else if (easyCues.some((cue) => text.includes(cue))) level = 1;
      return {
        orderIndex: q.orderIndex,
        question: q.question.slice(0, 70),
        difficulty: level === 3 ? "hard" : level === 1 ? "easy" : "medium",
        level,
      };
    });

    // A good ramp keeps early questions approachable and saves hard ones for last.
    const midpoint = Math.ceil(curve.length / 2);
    const firstHalf = curve.slice(0, midpoint);
    const secondHalf = curve.slice(midpoint);
    const firstHalfAvg = firstHalf.reduce((s, c) => s + c.level, 0) / midpoint;
    // A single-question curve has no second half to be "front-loaded"; mirror
    // the first half so it is not misclassified as a descending curve.
    const secondHalfAvg = secondHalf.length > 0
      ? secondHalf.reduce((s, c) => s + c.level, 0) / secondHalf.length
      : firstHalfAvg;
    const isRamping = secondHalfAvg >= firstHalfAvg;

    return {
      sessionId,
      curve,
      firstHalfAvgDifficulty: Math.round(firstHalfAvg * 10) / 10,
      secondHalfAvgDifficulty: Math.round(secondHalfAvg * 10) / 10,
      shape: isRamping ? "progressive-ramp" : "front-loaded",
      message: isRamping
        ? "Questions ramp from easier openers to harder depth — good flow."
        : "The hardest questions come early; consider reordering so you warm up first.",
      generatedAt: new Date().toISOString()
    };
  }

  async getPrepTimeBudget(userId: string, sessionId: string, totalMinutes = 60) {
    if (!Number.isFinite(totalMinutes) || totalMinutes < 5) {
      throw ApiError.badRequest("totalMinutes must be at least 5.");
    }
    if (!Number.isInteger(totalMinutes)) {
      throw ApiError.badRequest("totalMinutes must be a whole number.");
    }

    const session = await this.requireSession(userId, sessionId, {
      questions: { orderBy: { orderIndex: "asc" } },
    });
    const questions = session.questions;

    if (questions.length === 0) {
      throw ApiError.badRequest("This session has no questions to allocate prep time for.");
    }

    const MIN_MINUTES_PER_QUESTION = 3;
    const weights = questions.map((question) => {
      const words = (question.question ?? "").trim().split(/\s+/).filter(Boolean).length;
      const isBehavioral = /(tell me about|describe a time|example|conflict|failure|challenge)/i.test(question.question ?? "");
      return 1 + words / 40 + (isBehavioral ? 1 : 0);
    });
    const weightTotal = weights.reduce((sum, w) => sum + w, 0);

    const guaranteed = questions.length * MIN_MINUTES_PER_QUESTION;
    if (guaranteed > totalMinutes) {
      throw ApiError.badRequest(
        `${questions.length} questions need at least ${guaranteed} minutes at ${MIN_MINUTES_PER_QUESTION} min each; increase totalMinutes.`
      );
    }

    const flexible = totalMinutes - guaranteed;
    // Allocate flexible minutes with the largest-remainder method so rounding
    // one question down never pushes the total over (or under) the budget.
    const rawShares = weights.map((weight) => (weight / weightTotal) * flexible);
    const allocations = rawShares.map((share) => Math.floor(share));
    const distributed = allocations.reduce((sum, value) => sum + value, 0);
    const remaining = Math.max(0, flexible - distributed);
    const remainderOrder = rawShares
      .map((share, index) => ({ index, fraction: share - Math.floor(share) }))
      .sort((a, b) => b.fraction - a.fraction || a.index - b.index);
    for (let step = 0; step < remaining; step += 1) {
      allocations[remainderOrder[step % remainderOrder.length].index] += 1;
    }
    let cursor = 0;
    const plan = questions.map((question, index) => {
      const allocated = MIN_MINUTES_PER_QUESTION + allocations[index];
      const slot = {
        orderIndex: question.orderIndex,
        question: question.question,
        prepMinutes: allocated,
        startsAtMinute: cursor,
      };
      cursor += allocated;
      return slot;
    });

    return {
      sessionId,
      totalMinutes,
      questionCount: questions.length,
      plan,
      heaviestPrep: plan.reduce((max, slot) => (slot.prepMinutes > max.prepMinutes ? slot : max), plan[0]).question,
      message: `Spread ${totalMinutes} minutes over ${questions.length} question(s); save the biggest block for "${plan.reduce((max, slot) => (slot.prepMinutes > max.prepMinutes ? slot : max), plan[0]).question.slice(0, 60)}".`,
      generatedAt: new Date().toISOString()
    };
  }

  async getInterviewPerformanceSummary(userId: string) {
    // Aggregate in the database: the previous query loaded every session
    // with all its results and questions (including the answer text) just to
    // count them and average scores. Submitted answers are always trimmed
    // non-empty, so "answer is not null" matches the old answered filter.
    const [
      totalSessions,
      completedSessions,
      totalQuestions,
      answeredQuestions,
      scoreAggregate,
    ] = await Promise.all([
      prisma.interviewSession.count({ where: { userId } }),
      prisma.interviewSession.count({
        where: {
          userId,
          OR: [{ status: "COMPLETED" }, { results: { some: {} } }],
        },
      }),
      prisma.interviewQuestion.count({ where: { session: { userId } } }),
      prisma.interviewQuestion.count({
        where: { session: { userId }, answer: { not: null } },
      }),
      prisma.interviewResult.aggregate({
        where: { session: { userId } },
        _avg: { overallScore: true },
        _max: { overallScore: true },
      }),
    ]);

    const averageScore =
      scoreAggregate._avg.overallScore !== null
        ? Math.round(scoreAggregate._avg.overallScore)
        : 0;
    const bestScore = scoreAggregate._max.overallScore ?? 0;

    return {
      totalSessions,
      completedSessions,
      inProgressSessions: totalSessions - completedSessions,
      totalQuestions,
      answeredQuestions,
      completionRate: totalQuestions > 0 ? Math.round((answeredQuestions / totalQuestions) * 100) : 0,
      averageScore,
      bestScore,
      readinessLevel: averageScore >= 80 ? "High" : averageScore >= 60 ? "Moderate" : "Needs Preparation",
      summaryMessage: totalSessions === 0
        ? "No interview sessions recorded yet. Start your first session to build confidence."
        : `Completed ${completedSessions} of ${totalSessions} sessions with an average score of ${averageScore}%.`
    };
  }
}

export const interviewService = new InterviewService();
