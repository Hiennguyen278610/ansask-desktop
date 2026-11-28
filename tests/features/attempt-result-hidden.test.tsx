import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { AnswerRecord, Question } from '@/domain/types';
import { AttemptQuestionList } from '@/features/exam-result/components/AttemptQuestionList';
import { ScrollContext } from '@/layouts/AppLayout/MainContent/ScrollContext';

vi.mock('@tanstack/react-virtual', () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getTotalSize: () => count * 220,
    getVirtualItems: () =>
      Array.from({ length: count }, (_, index) => ({
        index,
        key: index,
        start: index * 220,
        size: 220,
      })),
    measureElement: () => undefined,
    options: { scrollMargin: 0 },
  }),
}));

const redactedQuestions: Question[] = [
  {
    id: 'q1',
    content: 'Thủ đô Việt Nam là gì?',
    options: [
      { id: 'q1-a', content: 'Hà Nội', isCorrect: false },
      { id: 'q1-b', content: 'Đà Nẵng', isCorrect: false },
    ],
  },
  {
    id: 'q2',
    content: '2 + 2 bằng mấy?',
    options: [
      { id: 'q2-a', content: '3', isCorrect: false },
      { id: 'q2-b', content: '4', isCorrect: false },
    ],
  },
  {
    id: 'q3',
    content: 'Câu bỏ trống?',
    options: [
      { id: 'q3-a', content: 'Phương án A', isCorrect: false },
      { id: 'q3-b', content: 'Phương án B', isCorrect: false },
    ],
  },
];

const answers: Record<string, AnswerRecord> = {
  q1: { selectedOptionId: 'q1-a', correct: true },
  q2: { selectedOptionId: 'q2-a', correct: false },
  q3: { selectedOptionId: null, correct: false },
};

describe('AttemptQuestionList when answersHidden is true', () => {
  it('highlights the user correct choice green and wrong choice red without revealing hidden answer keys', () => {
    render(
      createElement(
        ScrollContext.Provider,
        { value: null },
        createElement(AttemptQuestionList, {
          questions: redactedQuestions,
          answers,
          mode: 'quiz',
          filter: 'all',
          answersHidden: true,
        }),
      ),
    );

    // Q1: user picked q1-a and got it right -> highlighted green with "Bạn chọn • Đáp án đúng"
    const correctOptionRow = screen.getByText('Hà Nội').closest('[class*="rounded-"]');
    expect(correctOptionRow?.className).toContain('bg-[var(--success-soft)]');
    expect(screen.getByText('Bạn chọn • Đáp án đúng')).toBeTruthy();

    // Q2: user picked q2-a and got it wrong -> highlighted red with "Bạn chọn"
    const wrongOptionRow = screen.getByText('3').closest('[class*="rounded-"]');
    expect(wrongOptionRow?.className).toContain('bg-[var(--destroy-soft)]');
    expect(screen.getByText('Bạn chọn')).toBeTruthy();

    // Hidden correct option "4" on Q2 MUST NOT be highlighted green or tagged "Đáp án đúng"
    const hiddenRightOptionRow = screen.getByText('4').closest('[class*="rounded-"]');
    expect(hiddenRightOptionRow?.className).not.toContain('bg-[var(--success-soft)]');
    expect(screen.queryByText('Đáp án đúng')).toBeNull();

    // Q3: unanswered shows unanswered helper text and no answer revealed
    expect(screen.getByText('Bạn đã bỏ trống câu này.')).toBeTruthy();
  });

  it('reveals correct answer tag when answersHidden is false and isCorrect is present', () => {
    const revealedQuestions: Question[] = [
      {
        id: 'q2',
        content: '2 + 2 bằng mấy?',
        options: [
          { id: 'q2-a', content: '3', isCorrect: false },
          { id: 'q2-b', content: '4', isCorrect: true },
        ],
      },
    ];

    render(
      createElement(
        ScrollContext.Provider,
        { value: null },
        createElement(AttemptQuestionList, {
          questions: revealedQuestions,
          answers: { q2: { selectedOptionId: 'q2-a', correct: false } },
          mode: 'quiz',
          filter: 'all',
          answersHidden: false,
        }),
      ),
    );

    const revealedRightRow = screen.getByText('4').closest('[class*="rounded-"]');
    expect(revealedRightRow?.className).toContain('bg-[var(--success-soft)]');
    expect(screen.getByText('Đáp án đúng')).toBeTruthy();
  });
});
