import { z } from 'zod';

/** Trims, drops blanks, and deduplicates AI-generated string lists. */
const dedupedStrings = (minLength: number, maxLength: number, maxItems: number) =>
  z
    .array(z.string().min(minLength).max(maxLength))
    .max(maxItems)
    .transform((items) => Array.from(new Set(items.map((item) => item.trim()).filter(Boolean))));

/** Reusable 0-100 match score schema. */
export const matchScoreSchema = z.number().min(0).max(100);

export const resumeMatchingSchema = z.object({
  matchScore: matchScoreSchema,
  matchedSkills: dedupedStrings(1, 120, 40),
  missingSkills: dedupedStrings(1, 120, 40),
  priorityImprovements: dedupedStrings(2, 300, 5),
  interviewRiskAreas: dedupedStrings(2, 300, 10),
  overallAssessment: z.string().min(10).max(1000),
});

export type ResumeMatchingOutput = z.infer<typeof resumeMatchingSchema>;
