import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExamInput } from '@/domain/types';
import { MAX_EXAM_QUESTIONS, MAX_QUESTION_BATCH_BYTES } from '@/domain/exam-limits';
import { AppError, call } from '@/shared/api/client';
import { uploadExam } from '@/services/exam/upload';

vi.mock('@/shared/api/client', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/shared/api/client')>(),
  call: vi.fn(),
}));

const makeInput = (count: number): ExamInput => ({ title: 'Đề tiếng Việt', questions: Array.from({ length: count }, (_, i) => ({
  content: `Câu ${i + 1}`,
  options: [{ content: 'A', isCorrect: true }, { content: 'B', isCorrect: false }],
})) });

beforeEach(() => vi.mocked(call).mockReset());

function server() {
  let received = 0;
  vi.mocked(call).mockImplementation(async (command, args) => {
    const req = args?.req as Record<string, unknown>;
    if (command === 'exam_upload_begin') return { received, total: req.total };
    if (command === 'exam_upload_chunk') {
      expect(req.offset).toBe(received);
      const questions = req.questions as unknown[];
      expect(questions.length).toBeLessThanOrEqual(100);
      expect(new TextEncoder().encode(JSON.stringify(questions)).byteLength).toBeLessThanOrEqual(MAX_QUESTION_BATCH_BYTES);
      received += questions.length;
      return { received, total: 500 };
    }
    if (command === 'exam_upload_commit') return { id: 'exam', questionCount: received };
    return null;
  });
}

describe('sequential exam upload client', () => {
  it('awaits each 100-question batch and commits only after all 500 are acknowledged', async () => {
    server();
    const progress = vi.fn();
    const result = await uploadExam({ subjectId: 'subject' }, makeInput(500), progress);
    expect(result.questionCount).toBe(500);
    expect(vi.mocked(call).mock.calls.map(([command]) => command)).toEqual([
      'exam_upload_begin', ...Array(5).fill('exam_upload_chunk'), 'exam_upload_commit',
    ]);
    expect(progress.mock.calls.map(([p]) => p.received)).toEqual([0, 100, 200, 300, 400, 500]);
  });

  it('does not send the next batch before the previous request completes', async () => {
    server();
    const handler = vi.mocked(call).getMockImplementation()!;
    let release!: () => void;
    const waiting = new Promise<void>((resolve) => { release = resolve; });
    vi.mocked(call).mockImplementation(async (command, args) => {
      if (command === 'exam_upload_chunk' && (args?.req as { offset: number }).offset === 0) await waiting;
      return handler(command, args);
    });
    const pending = uploadExam({ subjectId: 'subject' }, makeInput(152));
    await vi.waitFor(() => expect(call).toHaveBeenCalledTimes(2));
    expect(vi.mocked(call).mock.calls[1][0]).toBe('exam_upload_chunk');
    release();
    expect((await pending).questionCount).toBe(152);
  });

  it('splits long Unicode questions by UTF-8 byte budget as well as count', async () => {
    server();
    const input = makeInput(30);
    input.questions = input.questions.map((q) => ({ ...q, content: 'ấ'.repeat(3000),
      options: Array.from({ length: 8 }, (_, i) => ({ content: 'ấ'.repeat(1000), isCorrect: i === 0 })) }));
    await uploadExam({ id: 'exam' }, input);
    const chunks = vi.mocked(call).mock.calls.filter(([command]) => command === 'exam_upload_chunk');
    expect(chunks.length).toBeGreaterThan(1);
  });

  it('retries a lost response or timeout with the same upload ID and offset', async () => {
    server();
    const handler = vi.mocked(call).getMockImplementation()!;
    let failures = 0;
    vi.mocked(call).mockImplementation(async (command, args) => {
      if (command === 'exam_upload_chunk' && failures < 2) {
        failures++;
        if (failures === 1) throw new TypeError('Network error');
        throw new AppError('TIMEOUT', 'Kết nối máy chủ quá lâu.');
      }
      return handler(command, args);
    });
    await uploadExam({ subjectId: 'subject' }, makeInput(1));
    const chunks = vi.mocked(call).mock.calls.filter(([command]) => command === 'exam_upload_chunk');
    expect(chunks).toHaveLength(3);
    expect(chunks[0][1]).toEqual(chunks[1][1]);
    expect(chunks[1][1]).toEqual(chunks[2][1]);
  });

  it('cancels staged data on validation failure and rejects oversized exams before sending', async () => {
    vi.mocked(call).mockImplementation(async (command) => {
      if (command === 'exam_upload_begin') return { received: 0 };
      if (command === 'exam_upload_chunk') throw new Error('Invalid answer');
      return null;
    });
    await expect(uploadExam({ id: 'exam' }, makeInput(1))).rejects.toThrow('Invalid answer');
    expect(vi.mocked(call).mock.calls.map(([command]) => command)).toEqual(['exam_upload_begin', 'exam_upload_chunk', 'exam_upload_cancel']);
    vi.mocked(call).mockClear();
    await expect(uploadExam({ id: 'exam' }, makeInput(MAX_EXAM_QUESTIONS + 1))).rejects.toThrow('500');
    const large = makeInput(100);
    large.questions.forEach((q) => { q.content = 'ấ'.repeat(10000); });
    await expect(uploadExam({ id: 'exam' }, large)).rejects.toThrow('1,4 MB');
    expect(call).not.toHaveBeenCalled();
  });
});
