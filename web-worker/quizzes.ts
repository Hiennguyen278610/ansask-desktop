import { z } from 'zod';

const text = (max: number) => z.string().trim().min(1).max(max);
const option = z.object({ content: text(1000), isCorrect: z.boolean() });
const question = z.object({
  content: text(3000),
  options: z.array(option).min(2).max(8)
    .refine((options) => options.filter(({ isCorrect }) => isCorrect).length === 1),
});

export const examInput = z.object({ title: text(180), questions: z.array(question).min(1).max(100) });
export type QuizQuestion = z.infer<typeof question>;
