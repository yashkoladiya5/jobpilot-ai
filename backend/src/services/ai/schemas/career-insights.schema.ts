import { z } from 'zod';
import { dedupedStrings, scoreSchema } from './shared';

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
