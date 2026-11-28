import { describe, expect, it } from 'vitest';
import { normalizeSearch } from '../../web-worker/search';

describe('Vietnamese search normalization', () => {
  it('lowercases Vietnamese uppercase letters including Đ, Ă, Â, Ê, Ô, Ơ, Ư and diacritics', () => {
    expect(normalizeSearch('Đại số TỐI ƯU')).toBe('đại số tối ưu');
    expect(normalizeSearch('ĐỀ THI ĂN ẤM Ế Ổ Ở Ứ')).toBe('đề thi ăn ấm ế ổ ở ứ');
  });

  it('normalizes NFD decomposed text to NFC and trims surrounding whitespace', () => {
    const nfd = '  Đại số  '.normalize('NFD');
    const nfc = 'đại số'.normalize('NFC');
    expect(normalizeSearch(nfd)).toBe(nfc);
    expect(normalizeSearch('   ')).toBe('');
  });
});
