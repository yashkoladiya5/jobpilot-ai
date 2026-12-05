import { z } from 'zod';

/** Trims, drops blanks, and deduplicates AI-generated string lists. */
const dedupedStrings = (minLength: number, maxLength: number, maxItems: number) =>
  z
    .array(z.string().min(minLength).max(maxLength))
    .max(maxItems)
    .transform((items) => Array.from(new Set(items.map((item) => item.trim()).filter(Boolean))));

/** Reusable 0-100 score schema for resume quality metrics. */
export const resumeScoreSchema = z.number().min(0).max(100);

export const resumeAnalysisSchema = z.object({
  atsScore: resumeScoreSchema,
  strengths: dedupedStrings(2, 300, 5),
  weaknesses: dedupedStrings(2, 300, 5),
  missingKeywords: dedupedStrings(1, 120, 30),
  suggestions: dedupedStrings(2, 300, 5),
  experienceSummary: z.string().min(10).max(1200),
  skillsSummary: z.string().min(5).max(800),
  recruiterFeedback: z.string().min(10).max(1200),
});

export type ResumeAnalysisOutput = z.infer<typeof resumeAnalysisSchema>;
