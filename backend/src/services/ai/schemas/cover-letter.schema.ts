import { z } from 'zod';

export const coverLetterSchema = z.object({
  coverLetter: z.string().min(100).max(5000),
  keyHighlights: z.array(z.string().min(2).max(200)).max(5),
  tone: z.string().min(2).max(40),
  wordCount: z.number().int().min(50).max(1000),
});

export type CoverLetterOutput = z.infer<typeof coverLetterSchema>;
