import { z } from 'zod';

export const QUESTION_CATEGORIES = ['HR', 'TECHNICAL', 'BEHAVIORAL', 'SITUATIONAL', 'FOLLOW_UP'] as const;
export const QUESTION_DIFFICULTIES = ['EASY', 'MEDIUM', 'HARD'] as const;

const normalizeEnum = (value: unknown): unknown =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

const questionSchema = z.object({
  // Trim before enforcing length so whitespace-padded questions and points
  // cannot pass the minimum length and then collapse to empty strings.
  question: z.string().trim().min(10).max(300),
  category: z.preprocess(normalizeEnum, z.enum(QUESTION_CATEGORIES)),
  difficulty: z.preprocess(normalizeEnum, z.enum(QUESTION_DIFFICULTIES)),
  expectedPoints: z
    .array(z.string().trim().min(3).max(300))
    .min(1)
    .max(8)
    // Deduplicate case-insensitively while keeping the first spelling and the
    // model's original ordering.
    .transform((points) => {
      const seen = new Set<string>();
      const result: string[] = [];
      for (const point of points) {
        const key = point.toLowerCase();
        if (!point || seen.has(key)) continue;
        seen.add(key);
        result.push(point);
      }
      return result;
    }),
});

export const interviewQuestionsSchema = z.object({
  hrQuestions: z.array(questionSchema).length(5),
  technicalQuestions: z.array(questionSchema).length(5),
  behavioralQuestions: z.array(questionSchema).length(5),
  situationalQuestions: z.array(questionSchema).length(5),
  followUpQuestions: z.array(questionSchema).length(3),
});

export type InterviewQuestionsOutput = z.infer<typeof interviewQuestionsSchema>;
