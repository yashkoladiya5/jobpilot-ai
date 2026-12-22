import { z } from 'zod';
import { dedupedStrings, scoreSchema } from './shared';

export const resumeMatchingSchema = z.object({
  matchScore: scoreSchema,
  matchedSkills: dedupedStrings(1, 120, 40),
  missingSkills: dedupedStrings(1, 120, 40),
  priorityImprovements: dedupedStrings(2, 300, 5),
  interviewRiskAreas: dedupedStrings(2, 300, 10),
  overallAssessment: z.string().trim().min(10).max(1000),
});

export type ResumeMatchingOutput = z.infer<typeof resumeMatchingSchema>;
