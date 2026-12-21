import { z } from 'zod';
import { dedupedStrings, scoreSchema } from './shared';

/** Reusable 0-100 score schema for resume quality metrics. */
export const resumeScoreSchema = scoreSchema;

export const resumeAnalysisSchema = z.object({
  atsScore: resumeScoreSchema,
  strengths: dedupedStrings(2, 300, 5),
  weaknesses: dedupedStrings(2, 300, 5),
  missingKeywords: dedupedStrings(1, 120, 30),
  suggestions: dedupedStrings(2, 300, 5),
  // Trim before length checks so whitespace-padded summaries cannot pass the
  // minimum while rendering as blank copy in the UI.
  experienceSummary: z.string().trim().min(10).max(1200),
  skillsSummary: z.string().trim().min(5).max(800),
  recruiterFeedback: z.string().trim().min(10).max(1200),
});

export type ResumeAnalysisOutput = z.infer<typeof resumeAnalysisSchema>;
