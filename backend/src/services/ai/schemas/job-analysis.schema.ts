import { z } from 'zod';

export const jobAnalysisSchema = z.object({
  requiredSkills: z.array(z.string().min(1).max(120)).max(40),
  preferredSkills: z.array(z.string().min(1).max(120)).max(40),
  experienceRequired: z.string().min(2).max(200),
  missingSkills: z.array(z.string().min(1).max(120)).max(40),
  resumeMatchScore: z.number().min(0).max(100).nullable(),
  recommendedChanges: z.array(z.string().min(2).max(300)).max(10),
});

export type JobAnalysisOutput = z.infer<typeof jobAnalysisSchema>;
