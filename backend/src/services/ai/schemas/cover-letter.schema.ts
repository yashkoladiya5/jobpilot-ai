import { z } from 'zod';

/** Trims, drops blanks, and deduplicates AI-generated string lists. */
const dedupedStrings = (minLength: number, maxLength: number, maxItems: number) =>
  z
    .array(z.string().min(minLength).max(maxLength))
    .max(maxItems)
    .transform((items) => Array.from(new Set(items.map((item) => item.trim()).filter(Boolean))));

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
