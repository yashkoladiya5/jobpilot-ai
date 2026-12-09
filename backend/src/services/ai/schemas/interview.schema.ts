import { z } from 'zod';

export const QUESTION_CATEGORIES = ['HR', 'TECHNICAL', 'BEHAVIORAL', 'SITUATIONAL', 'FOLLOW_UP'] as const;
export const QUESTION_DIFFICULTIES = ['EASY', 'MEDIUM', 'HARD'] as const;

const questionSchema = z.object({
  // Trim before enforcing length so whitespace-padded questions and points
  // cannot pass the minimum length and then collapse to empty strings.
  question: z.string().trim().min(10).max(300),
  category: z.enum(QUESTION_CATEGORIES),
  difficulty: z.enum(QUESTION_DIFFICULTIES),
  expectedPoints: z
    .array(z.string().trim().min(3).max(300))
    .min(1)
    .max(8)
    .transform((points) => Array.from(new Set(points.filter(Boolean)))),
});

export const interviewQuestionsSchema = z.object({
  hrQuestions: z.array(questionSchema).length(5),
  technicalQuestions: z.array(questionSchema).length(5),
  behavioralQuestions: z.array(questionSchema).length(5),
  situationalQuestions: z.array(questionSchema).length(5),
  followUpQuestions: z.array(questionSchema).length(3),
});

export type InterviewQuestionsOutput = z.infer<typeof interviewQuestionsSchema>;
