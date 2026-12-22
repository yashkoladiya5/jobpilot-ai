export interface CareerDataInput {
  totalApplications: number;
  applicationsByStatus: { status: string; count: number }[];
  recentApplications: number; // last 7 days
  interviewsThisMonth: number;
  offersThisMonth: number;
  rejectionRate: number;
  totalResumes: number;
  analyzedResumes: number;
  averageAtsScore: number | null;
  matchedJobsCount: number;
  averageMatchScore: number | null;
  completedInterviews: number;
  averageInterviewScore: number | null;
}

import { JSON_ONLY_RULES } from "./prompt-guards";

/**
 * Renders the career payload as one labeled line per metric. Serializing the
 * object to JSON and truncating the string could cut the JSON mid-token and
 * hand the model invalid syntax to guess around; line-based data stays fully
 * readable at any length and every metric is always present.
 */
const renderCareerData = (data: CareerDataInput): string =>
  [
    `Total applications: ${data.totalApplications}`,
    `Applications in the last 7 days: ${data.recentApplications}`,
    `Interviews this month: ${data.interviewsThisMonth}`,
    `Offers this month: ${data.offersThisMonth}`,
    `Rejection rate: ${data.rejectionRate}%`,
    `Resumes uploaded: ${data.totalResumes} (analyzed: ${data.analyzedResumes})`,
    `Average ATS score: ${data.averageAtsScore ?? "unavailable"}`,
    `Jobs matched: ${data.matchedJobsCount} (average match: ${data.averageMatchScore ?? "unavailable"})`,
    `Completed interviews: ${data.completedInterviews} (average score: ${data.averageInterviewScore ?? "unavailable"})`,
    `Applications by status: ${
      data.applicationsByStatus
        .map((entry) => `${entry.status}=${entry.count}`)
        .join(", ") || "none"
    }`,
  ].join("\n");

export function buildCareerInsightsPrompt(data: CareerDataInput): string {
  const payload = renderCareerData(data);
  return `You are an expert career analytics AI. Analyze the following career data and provide actionable insights.

RESPONSE RULES:
- ${JSON_ONLY_RULES}
- Base every score on the supplied counts; do not assume missing history.

Respond with valid JSON matching this exact schema:
{
  "careerScore": number (0-100),
  "interviewReadiness": number (0-100),
  "resumeStrength": number (0-100),
  "jobMatchQuality": number (0-100),
  "applicationSuccessRate": number (0-100),
  "skillGaps": string[],
  "recommendations": string[] (max 5 actionable recommendations)
}

CAREER DATA:
${payload}

Remember: ONLY return valid JSON. No markdown, no explanations, no other text.`;
}
