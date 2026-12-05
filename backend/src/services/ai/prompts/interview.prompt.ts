import { normalizeWhitespace, truncateWords } from "../../../utils/text";

export function buildInterviewQuestionsPrompt(
  jobDescription: string,
  resumeText?: string
): string {
  const cleanJobDescription = truncateWords(normalizeWhitespace(jobDescription), 1800);
  const cleanResume = resumeText
    ? truncateWords(normalizeWhitespace(resumeText), 1200)
    : undefined;
  let prompt = `You are an expert interview coach. Based on the job description below, generate comprehensive interview questions.

Respond ONLY with valid JSON matching this exact schema:
{
  "hrQuestions": { "question": string, "category": "HR", "difficulty": "EASY" | "MEDIUM" | "HARD", "expectedPoints": string[] }[] (5 questions),
  "technicalQuestions": { "question": string, "category": "TECHNICAL", "difficulty": "EASY" | "MEDIUM" | "HARD", "expectedPoints": string[] }[] (5 questions),
  "behavioralQuestions": { "question": string, "category": "BEHAVIORAL", "difficulty": "EASY" | "MEDIUM" | "HARD", "expectedPoints": string[] }[] (5 questions),
  "situationalQuestions": { "question": string, "category": "SITUATIONAL", "difficulty": "EASY" | "MEDIUM" | "HARD", "expectedPoints": string[] }[] (5 questions),
  "followUpQuestions": { "question": string, "category": "FOLLOW_UP", "difficulty": "EASY" | "MEDIUM" | "HARD", "expectedPoints": string[] }[] (3 questions)
}

JOB DESCRIPTION:
${cleanJobDescription}`;

  if (cleanResume) {
    prompt += `\n\nCandidate's Resume:
${cleanResume}

Tailor questions to this candidate's specific background and the job requirements.`;
  }

  prompt += `\n\nRemember: ONLY return valid JSON. No markdown, no explanations, no other text.`;
  prompt += `\nEnsure a realistic difficulty mix (roughly 40% EASY, 40% MEDIUM, 20% HARD) and keep every question under 40 words.`;
  return prompt;
}
