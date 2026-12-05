import { z } from 'zod';

/** Trims, drops blanks, and deduplicates AI-generated string lists. */
const dedupedStrings = (minLength: number, maxLength: number, maxItems: number) =>
  z
    .array(z.string().min(minLength).max(maxLength))
    .max(maxItems)
    .transform((items) => Array.from(new Set(items.map((item) => item.trim()).filter(Boolean))));

/** Shared cap for every skill list returned by the model. */
export const MAX_SKILLS = 40;

export const jobAnalysisSchema = z.object({
  requiredSkills: dedupedStrings(1, 120, MAX_SKILLS),
  preferredSkills: dedupedStrings(1, 120, MAX_SKILLS),
  experienceRequired: z.string().min(2).max(200),
  missingSkills: dedupedStrings(1, 120, MAX_SKILLS),
  resumeMatchScore: z.number().min(0).max(100).nullable(),
  recommendedChanges: dedupedStrings(2, 300, 10),
});

export type JobAnalysisOutput = z.infer<typeof jobAnalysisSchema>;
