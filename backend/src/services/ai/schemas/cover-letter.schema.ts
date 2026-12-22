import { z } from 'zod';
import { dedupedStrings } from './shared';
import { SUPPORTED_COVER_LETTER_TONES } from '../../../constants';

/**
 * Tones the generation endpoint and UI support. Read from the canonical
 * constant so the model can never return a tone the service rejects.
 */
export const coverLetterToneSchema = z.enum(SUPPORTED_COVER_LETTER_TONES);

export const coverLetterSchema = z.object({
  // Trim before length checks so whitespace-padded letters cannot pass the
  // minimum while rendering as blank content.
  coverLetter: z.string().trim().min(100).max(5000),
  keyHighlights: dedupedStrings(2, 200, 5),
  tone: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.union([coverLetterToneSchema, z.string().min(2).max(40)])),
  wordCount: z.number().int().min(50).max(1000),
});

export type CoverLetterOutput = z.infer<typeof coverLetterSchema>;
