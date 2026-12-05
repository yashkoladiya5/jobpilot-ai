import { z } from 'zod';

/** Trims, drops blanks, and deduplicates AI-generated string lists. */
const dedupedStrings = (minLength: number, maxLength: number, maxItems: number) =>
  z
    .array(z.string().min(minLength).max(maxLength))
    .max(maxItems)
    .transform((items) => Array.from(new Set(items.map((item) => item.trim()).filter(Boolean))));

export const QUESTION_CATEGORIES = ['HR', 'TECHNICAL', 'BEHAVIORAL', 'SITUATIONAL', 'FOLLOW_UP'] as const;
export const QUESTION_DIFFICULTIES = ['EASY', 'MEDIUM', 'HARD'] as const;

const questionSchema = z.object({
  question: z.string().min(10).max(300),
  category: z.enum(QUESTION_CATEGORIES),
  difficulty: z.enum(QUESTION_DIFFICULTIES),
  expectedPoints: z
    .array(z.string().min(3).max(300))
    .min(1)
    .max(8)
    .transform((points) => Array.from(new Set(points.map((point) => point.trim()).filter(Boolean)))),
});

export const interviewQuestionsSchema = z.object({
  hrQuestions: z.array(questionSchema).length(5),
  technicalQuestions: z.array(questionSchema).length(5),
  behavioralQuestions: z.array(questionSchema).length(5),
  situationalQuestions: z.array(questionSchema).length(5),
  followUpQuestions: z.array(questionSchema).length(3),
});

export type InterviewQuestionsOutput = z.infer<typeof interviewQuestionsSchema>;
