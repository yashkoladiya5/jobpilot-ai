import { z } from 'zod';

export const resumeAnalysisSchema = z.object({
  atsScore: z.number().min(0).max(100),
  strengths: z.array(z.string().min(2).max(300)).max(5),
  weaknesses: z.array(z.string().min(2).max(300)).max(5),
  missingKeywords: z.array(z.string().min(1).max(120)).max(30),
  suggestions: z.array(z.string().min(2).max(300)).max(5),
  experienceSummary: z.string().min(10).max(1200),
  skillsSummary: z.string().min(5).max(800),
  recruiterFeedback: z.string().min(10).max(1200),
});

export type ResumeAnalysisOutput = z.infer<typeof resumeAnalysisSchema>;
