import { z } from 'zod';
import { MAX_EXAM_BYTES, MAX_EXAM_QUESTIONS } from '../src/domain/exam-limits';

const text = (max: number) => z.string().trim().min(1).max(max);
const option = z.object({ content: text(1000), isCorrect: z.boolean() });
export const question = z.object({
  content: text(3000),
  options: z.array(option).min(2).max(8)
    .refine((options) => options.filter(({ isCorrect }) => isCorrect).length === 1),
});

export const examInput = z.object({ title: text(180), questions: z.array(question).min(1).max(MAX_EXAM_QUESTIONS) })
  .refine((input) => new TextEncoder().encode(JSON.stringify(input.questions)).byteLength <= MAX_EXAM_BYTES,
    { message: 'Nội dung bộ đề quá lớn (tối đa 1,4 MB).' });
export type QuizQuestion = z.infer<typeof question>;
