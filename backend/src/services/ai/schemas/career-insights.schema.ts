import { z } from 'zod';
import { dedupedStrings, scoreSchema } from './shared';

/** Reusable 0-100 score schema for every career dimension. */
export const careerScoreSchema = scoreSchema;

export const careerInsightsSchema = z.object({
  careerScore: scoreSchema,
  interviewReadiness: scoreSchema,
  resumeStrength: scoreSchema,
  jobMatchQuality: scoreSchema,
  applicationSuccessRate: scoreSchema,
  skillGaps: dedupedStrings(2, 120, 10),
  recommendations: dedupedStrings(2, 200, 5),
});

export type CareerInsightsOutput = z.infer<typeof careerInsightsSchema>;
