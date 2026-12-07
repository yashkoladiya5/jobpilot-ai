import { z } from 'zod';
import { dedupedStrings } from './shared';

/** Tones the generation endpoint and UI currently support. */
export const coverLetterToneSchema = z.enum([
  'professional',
  'friendly',
  'enthusiastic',
  'formal',
  'confident',
]);

export const coverLetterSchema = z.object({
  coverLetter: z.string().min(100).max(5000),
  keyHighlights: dedupedStrings(2, 200, 5),
  tone: z.union([coverLetterToneSchema, z.string().min(2).max(40)]),
  wordCount: z.number().int().min(50).max(1000),
});

export type CoverLetterOutput = z.infer<typeof coverLetterSchema>;
