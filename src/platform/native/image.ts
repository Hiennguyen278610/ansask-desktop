import { call } from '@/shared/api/client';

const tag = /\[img:([^\]\r\n]*)\]/;
export const limit = 10_000_000;

export function splitImage(text: string) {
  const match = tag.exec(text);
  if (!match) return;
  return {
    before: text.slice(0, match.index),
    path: match[1],
    after: text.slice(match.index + match[0].length),
  };
}

export function validateImage(text: string) {
  const count = text.split('[img:').length - 1;
  if (!count) return;
  if (count > 1) return 'Mỗi câu chỉ được có một ảnh.';
  const image = splitImage(text);
  if (!image || (image.path !== 'upload' && !/^(?:\/|[A-Za-z]:[\\/])/.test(image.path))) {
    return 'Dùng [img:upload] hoặc đường dẫn ảnh tuyệt đối của ứng dụng.';
  }
}

export function insertImage(text: string, cursor: number, path: string) {
  const image = splitImage(text);
  const before = image?.before ?? text.slice(0, cursor);
  const after = image?.after ?? text.slice(cursor);
  return before + '[img:' + path + ']' + after;
}

export async function upload(file: File) {
  if (file.size > limit) throw new Error('Ảnh vượt quá 10 MB.');
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
  } catch {
    throw new Error('Không đọc được ảnh. Hãy chọn ảnh khác.');
  } finally {
    URL.revokeObjectURL(url);
  }
  const encoded = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = () => reject(new Error('Không đọc được tệp ảnh.'));
    reader.readAsDataURL(file);
  });
  return call<string>('save_image', { encoded });
}

export async function checkImages(questions: { content: string }[]) {
  for (const [index, { content }] of questions.entries()) {
    const problem = validateImage(content);
    if (problem) throw new Error(`Câu ${index + 1}: ${problem}`);
    const image = splitImage(content);
    if (image && image.path !== 'upload') {
      try {
        await call('read_image', { path: image.path, checkOnly: true });
      } catch (error) {
        throw new Error(`Câu ${index + 1}: ${String(error)}`);
      }
    }
  }
}
