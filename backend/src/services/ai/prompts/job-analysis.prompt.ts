import { normalizeWhitespace, truncateWords } from "../../../utils/text";

export function buildJobAnalysisPrompt(jobDescription: string, resumeText?: string): string {
  // Cap pasted text so oversized documents cannot blow the model context or
  // the per-request cost budget.
  const cleanJobDescription = truncateWords(normalizeWhitespace(jobDescription), 1800);
  const cleanResume = resumeText
    ? truncateWords(normalizeWhitespace(resumeText), 1200)
    : undefined;
  let prompt = `You are an expert job description analyst and career coach. Analyze the following job description and provide structured insights.

Respond ONLY with valid JSON matching this exact schema:
{
  "requiredSkills": string[],
  "preferredSkills": string[],
  "experienceRequired": string,
  "missingSkills": string[],
  "resumeMatchScore": number (0-100, null if no resume provided),
  "recommendedChanges": string[]
}

JOB DESCRIPTION:
${cleanJobDescription}`;

  if (cleanResume) {
    prompt += `\n\nRESUME FOR MATCHING:
${cleanResume}

Compare the resume against the job description to determine match score and missing skills.`;
  } else {
    prompt += `\n\nAnalyze this job description independently. Set resumeMatchScore to null since no resume is provided for comparison.`;
  }

  prompt += `\n\nRemember: ONLY return valid JSON. No markdown, no explanations, no other text.`;
  prompt += `\nKeep every skill name short (1-3 words) and list requirements in the order the posting emphasizes them.`;
  return prompt;
}
