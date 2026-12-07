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

import { truncateWords } from "../../../utils/text";
import { JSON_ONLY_RULES, UNTRUSTED_INPUT_GUARD, wrapUntrusted } from "./prompt-guards";

export function buildCareerInsightsPrompt(data: CareerDataInput): string {
  // Normalize the numeric payload and cap serialized size defensively.
  const payload = truncateWords(JSON.stringify(data), 1200);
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
