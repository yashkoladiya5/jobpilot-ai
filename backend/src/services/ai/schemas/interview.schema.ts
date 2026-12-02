import { z } from 'zod';

const questionSchema = z.object({
  question: z.string().min(10).max(300),
  category: z.enum(['HR', 'TECHNICAL', 'BEHAVIORAL', 'SITUATIONAL', 'FOLLOW_UP']),
  difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']),
  expectedPoints: z.array(z.string().min(3).max(300)).min(1).max(8),
});

export const interviewQuestionsSchema = z.object({
  hrQuestions: z.array(questionSchema).length(5),
  technicalQuestions: z.array(questionSchema).length(5),
  behavioralQuestions: z.array(questionSchema).length(5),
  situationalQuestions: z.array(questionSchema).length(5),
  followUpQuestions: z.array(questionSchema).length(3),
});

export type InterviewQuestionsOutput = z.infer<typeof interviewQuestionsSchema>;
