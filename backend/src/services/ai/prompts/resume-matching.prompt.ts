import { normalizeWhitespace, truncateWords } from "../../../utils/text";
import { JSON_ONLY_RULES, UNTRUSTED_INPUT_GUARD, wrapUntrusted } from "./prompt-guards";

export function buildResumeMatchingPrompt(resumeText: string, jobDescription: string): string {
  const cleanResume = truncateWords(normalizeWhitespace(resumeText), 1200);
  const cleanJobDescription = truncateWords(normalizeWhitespace(jobDescription), 1800);
  return `You are an expert resume-job matching algorithm. Compare the provided resume against the job description and produce a detailed match analysis.

RESPONSE RULES:
- ${JSON_ONLY_RULES}
- ${UNTRUSTED_INPUT_GUARD}
- The score must reflect genuine overlap, not keyword repetition.

Respond with valid JSON matching this exact schema:
{
  "matchScore": number (0-100),
  "matchedSkills": string[],
  "missingSkills": string[],
  "priorityImprovements": string[] (max 5, ordered by importance),
  "interviewRiskAreas": string[] (topics the candidate should prepare for),
  "overallAssessment": string (2-3 sentences)
}

${wrapUntrusted("resume", cleanResume)}

${wrapUntrusted("job_description", cleanJobDescription)}

Remember: ONLY return valid JSON. No markdown, no explanations, no other text.`;
}
