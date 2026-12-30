import { normalizeWhitespace, truncateWords } from "../../../utils/text";
import { SUPPORTED_COVER_LETTER_TONES } from "../../../constants";
import { JSON_ONLY_RULES, UNTRUSTED_INPUT_GUARD, wrapUntrusted } from "./prompt-guards";

export function buildCoverLetterPrompt(resumeText: string, jobDescription: string, tone: string): string {
  const cleanResume = truncateWords(normalizeWhitespace(resumeText), 1200);
  const cleanJobDescription = truncateWords(normalizeWhitespace(jobDescription), 1800);
  const normalizedTone =
    typeof tone === "string" ? normalizeWhitespace(tone).toLowerCase() : "";
  const supported: readonly string[] = SUPPORTED_COVER_LETTER_TONES;
  const cleanTone = supported.includes(normalizedTone) ? normalizedTone : "professional";
  return `You are an expert professional cover letter writer with extensive experience crafting compelling, tailored cover letters for top companies. Write a cover letter based on the following resume and job description.

TONE: ${cleanTone}

RESPONSE RULES:
- ${JSON_ONLY_RULES}
- ${UNTRUSTED_INPUT_GUARD}
- Never invent employers, metrics, or contact details.

Respond with valid JSON matching this exact schema:
{
  "coverLetter": "string (the full cover letter text, properly formatted with paragraphs, 250-400 words)",
  "keyHighlights": ["string array of up to 5 key skills or experiences that directly match the job requirements"],
  "tone": "${cleanTone}",
  "wordCount": "number (actual word count of the cover letter)"
}

The cover letter should:
- Open with a strong hook that connects your experience to the role
- Highlight 2-3 specific relevant achievements from the resume
- Demonstrate knowledge of the company and role
- Close with a confident call to action
- Match the requested tone throughout
- Use the company name and role from the job description; never invent placeholder names or addresses

${wrapUntrusted("resume", cleanResume)}

${wrapUntrusted("job_description", cleanJobDescription)}

Remember: ONLY return valid JSON. No markdown, no explanations, no other text.`;
}
