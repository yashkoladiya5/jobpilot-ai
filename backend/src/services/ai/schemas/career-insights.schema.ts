import { z } from 'zod';

/** Trims, drops blanks, and deduplicates AI-generated string lists. */
const dedupedStrings = (minLength: number, maxLength: number, maxItems: number) =>
  z
    .array(z.string().min(minLength).max(maxLength))
    .max(maxItems)
    .transform((items) => Array.from(new Set(items.map((item) => item.trim()).filter(Boolean))));

/** Reusable 0-100 score schema for every career dimension. */
export const careerScoreSchema = z.number().min(0).max(100);

export const careerInsightsSchema = z.object({
  careerScore: z.number().min(0).max(100),
  interviewReadiness: z.number().min(0).max(100),
  resumeStrength: z.number().min(0).max(100),
  jobMatchQuality: z.number().min(0).max(100),
  applicationSuccessRate: z.number().min(0).max(100),
  skillGaps: dedupedStrings(2, 120, 10),
  recommendations: dedupedStrings(2, 200, 5),
});

export type CareerInsightsOutput = z.infer<typeof careerInsightsSchema>;
