import { z } from 'zod';

export const resumeMatchingSchema = z.object({
  matchScore: z.number().min(0).max(100),
  matchedSkills: z.array(z.string().min(1).max(120)).max(40),
  missingSkills: z.array(z.string().min(1).max(120)).max(40),
  priorityImprovements: z.array(z.string().min(2).max(300)).max(5),
  interviewRiskAreas: z.array(z.string().min(2).max(300)).max(10),
  overallAssessment: z.string().min(10).max(1000),
});

export type ResumeMatchingOutput = z.infer<typeof resumeMatchingSchema>;
