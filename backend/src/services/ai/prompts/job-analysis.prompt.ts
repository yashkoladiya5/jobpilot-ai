import { normalizeWhitespace, truncateWords } from "../../../utils/text";
import { JSON_ONLY_RULES, UNTRUSTED_INPUT_GUARD, wrapUntrusted } from "./prompt-guards";

export function buildJobAnalysisPrompt(jobDescription: string, resumeText?: string): string {
  // Cap pasted text so oversized documents cannot blow the model context or
  // the per-request cost budget.
  const cleanJobDescription = truncateWords(normalizeWhitespace(jobDescription), 1800);
  const cleanResume = resumeText
    ? truncateWords(normalizeWhitespace(resumeText), 1200)
    : undefined;
  let prompt = `You are an expert job description analyst and career coach. Analyze the following job description and provide structured insights.

RESPONSE RULES:
- ${JSON_ONLY_RULES}
- ${UNTRUSTED_INPUT_GUARD}
- Never invent requirements that are not stated or clearly implied by the posting.

Respond with valid JSON matching this exact schema:
{
  "requiredSkills": string[],
  "preferredSkills": string[],
  "experienceRequired": string,
  "missingSkills": string[],
  "resumeMatchScore": number (0-100, null if no resume provided),
  "recommendedChanges": string[]
}

${wrapUntrusted("job_description", cleanJobDescription)}`;

  if (cleanResume) {
    prompt += `\n\n${wrapUntrusted("resume", cleanResume)}

Compare the resume against the job description to determine match score and missing skills.`;
  } else {
    prompt += `\n\nAnalyze this job description independently. Set resumeMatchScore to null since no resume is provided for comparison.`;
  }

  prompt += `\n\nRemember: ONLY return valid JSON. No markdown, no explanations, no other text.`;
  prompt += `\nKeep every skill name short (1-3 words) and list requirements in the order the posting emphasizes them.`;
  return prompt;
}
