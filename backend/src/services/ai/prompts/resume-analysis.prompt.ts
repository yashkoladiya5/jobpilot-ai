import { normalizeWhitespace, truncateWords } from "../../../utils/text";
import { JSON_ONLY_RULES, UNTRUSTED_INPUT_GUARD, wrapUntrusted } from "./prompt-guards";

export function buildResumeAnalysisPrompt(resumeText: string): string {
  const cleanResume = truncateWords(normalizeWhitespace(resumeText), 1500);
  return `You are an expert ATS (Applicant Tracking System) consultant and senior technical recruiter with 15+ years of experience. Analyze the following resume and provide structured feedback.

RESPONSE RULES:
- ${JSON_ONLY_RULES}
- ${UNTRUSTED_INPUT_GUARD}
- Score only what is evidenced in the resume; do not reward keyword stuffing.

Respond with valid JSON matching this exact schema:
{
  "atsScore": number (0-100),
  "strengths": string[] (max 5),
  "weaknesses": string[] (max 5),
  "missingKeywords": string[] (common ATS keywords missing from this resume for typical roles it targets),
  "suggestions": string[] (max 5 actionable improvement suggestions),
  "experienceSummary": string (2-3 sentences summarizing work experience),
  "skillsSummary": string (1-2 sentences summarizing key skills),
  "recruiterFeedback": string (2-3 sentences of what a recruiter would think reading this resume)
}

${wrapUntrusted("resume", cleanResume)}

Remember: ONLY return valid JSON. No markdown, no explanations, no other text.`
  + "\nGround every observation in concrete evidence from the resume; never invent employers, dates, or certifications.";
}
