import { describe, expect, it, vi } from 'vitest';
import { checkImages, insertImage, limit, splitImage, upload, validateImage } from '@/platform/native/image';
import { parseJson, parseText, toJson, toText } from '@/domain/exam-format';
import { PROMPT_JSON, PROMPT_TEXT } from '@/features/ai-guide/prompts';
import { call } from '@/shared/api/client';

vi.mock('@/platform/media', () => import('@/platform/native'));
vi.mock('@/shared/api/client', () => ({ call: vi.fn() }));

const path = '/data/user/0/com.ansask.desktop/files/question-images/test.jpg';
const tag = `[img:${path}]`;
const options = [{ content: 'A', isCorrect: false }, { content: 'B', isCorrect: true }];

describe('Native question images', () => {
  it.each([0, 2, 4])('inserts at offset %i', (cursor) => {
    const text = 'Hình';
    expect(insertImage(text, cursor, path)).toBe(text.slice(0, cursor) + tag + text.slice(cursor));
  });

  it.each(['[img:upload]', '[img:/old.jpg]'])('replaces %s, leaving prose intact', old => {
    expect(insertImage('A' + old + '\nB', 0, path)).toBe('A' + tag + '\nB');
    expect(splitImage('A' + tag + '\nB')).toEqual({ before: 'A', path, after: '\nB' });
  });

  it('retains mixed questions and options through TXT and both JSON forms', () => {
    const questions = ['Văn bản', 'Hình [img:upload]\nÝ tiếp theo?', tag + ' Hình gì?']
      .map(content => ({ content, options }));
    for (const title of [undefined, 'Đề']) {
      const json = parseJson(toJson(questions, title));
      expect(json).toMatchObject({ ok: true, value: questions });
      if (!json.ok) throw Error();
      const txt = parseText(toText(json.value, title));
      expect(txt).toMatchObject({ ok: true, value: questions });
      if (!txt.ok) throw Error();
      expect(toJson(txt.value, title)).toEqual(toJson(questions, title));
    }
  });

  it.each([tag + tag, '[img:upload]' + tag, '[img:upload]\n[img:upload]'])('flags duplicate %s', content => {
    const qs = [{ content: 'A', options }, { content, options }];
    for (const result of [parseText(toText(qs)), parseJson(toJson(qs))]) {
      expect(result).toMatchObject({ ok: false, errors: [{ questionIndex: 1 }] });
    }
  });

  it('rejects malformed and external paths and checks stored files before saving', async () => {
    for (const text of ['[img:]', '[img:abc', '[img:https://example.org]']) expect(validateImage(text)).toBeTruthy();
    vi.mocked(call).mockRejectedValueOnce(new Error('Ảnh vượt quá 10 MB.'));
    await expect(checkImages([{ content: '[img:upload]' }, { content: tag }])).rejects.toThrow('Câu 2');
    expect(call).toHaveBeenCalledWith('read_image', { path, checkOnly: true });
  });

  it('rejects oversize before decoding', async () => {
    await expect(upload(new File([new Uint8Array(limit + 1)], 'large.jpg'))).rejects.toThrow('10 MB');
  });

  it.each([PROMPT_TEXT, PROMPT_JSON])('includes the ordered conversation before final formatting', prompt => {
    expect(prompt).toContain('DOCX hoặc PDF');
    expect(prompt).toContain('tối đa một thẻ mỗi câu');
    expect(prompt).toContain('[img:upload]');
    expect(prompt).toContain('**Câu i**: <đoạn trích nguyên văn thể hiện cần ảnh>');
    const steps = ['1. Tôn trọng', '##MỘT SỐ CÂU TRONG ĐỀ CẦN ẢNH DỰA THEO NỘI DUNG',
      'ẢNH CẦN THÊM LÀ GÌ', 'YÊU CẦU ĐỊNH DẠNG'].map(s => prompt.indexOf(s));
    expect(steps.every(i => i >= 0)).toBe(true);
    expect(steps).toEqual([...steps].sort((a,b) => a-b));
  });
});

it('retains a Windows drive path through both source formats', () => {
  const content = String.raw`Hình [img:C:\Users\An\AppData\Roaming\question-images\image.jpg]`;
  expect(validateImage(content)).toBeUndefined();
  expect(parseText(toText([{ content, options }]))).toMatchObject({ ok: true, value: [{ content }] });
  expect(parseJson(toJson([{ content, options }]))).toMatchObject({ ok: true, value: [{ content }] });
});
