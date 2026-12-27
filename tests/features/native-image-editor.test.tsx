import React, { useState } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { Editor } from '@/platform/native/QuestionImage';
import { upload } from '@/platform/native/image';

vi.mock('@/shared/api/client', () => ({ call: vi.fn(async () => 'encoded') }));
vi.mock('@/platform/native/image', async (original) => ({
  ...await original<typeof import('@/platform/native/image')>(),
  upload: vi.fn(async () => '/app/new.jpg'),
}));

afterEach(cleanup);

function setup(initial: string) {
  const changed = vi.fn();
  function Form() {
    const [text, setText] = useState(initial);
    return <Editor uid="test" text={text} onChange={(value) => {
      setText(value);
      changed(value);
    }} />;
  }
  const { container } = render(<Form />);
  const choose = () => fireEvent.change(container.querySelector('input')!, {
    target: { files: [new File(['test'], 'photo.jpg')] },
  });
  return { changed, choose, container };
}

it('renders the placeholder in place, edits both sides and removes the image without losing text', async () => {
  const { container, changed, choose } = setup('Trước[img:upload]Sau');
  const button = screen.getByRole('button', { name: 'Tải ảnh lên' });
  expect(screen.queryByRole('textbox')).toBeNull();
  expect(container.textContent).not.toContain('[img:');
  expect(screen.getByText('Trước').compareDocumentPosition(button)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  expect(screen.getByText('Sau').compareDocumentPosition(button)).toBe(Node.DOCUMENT_POSITION_PRECEDING);
  fireEvent.click(button);
  choose();
  await screen.findByRole('img');
  expect(changed).toHaveBeenLastCalledWith('Trước[img:/app/new.jpg]Sau');
  expect(container.textContent).not.toContain('/app/');
  fireEvent.click(screen.getByText('Sửa nội dung'));
  const [before, after] = screen.getAllByRole('textbox');
  expect((before as HTMLTextAreaElement).value).toBe('Trước');
  expect((after as HTMLTextAreaElement).value).toBe('Sau');
  fireEvent.change(before, { target: { value: 'A' } });
  fireEvent.change(after, { target: { value: 'B' } });
  expect(changed).toHaveBeenLastCalledWith('A[img:/app/new.jpg]B');
  fireEvent.click(screen.getByText('Xong'));
  fireEvent.click(screen.getByText('Gỡ ảnh'));
  expect(changed).toHaveBeenLastCalledWith('AB');
});

it('inserts at the caret and preserves the current image on upload failure', async () => {
  const { changed, choose } = setup('AB');
  fireEvent.click(screen.getByText('Sửa nội dung'));
  (screen.getByRole('textbox') as HTMLTextAreaElement).setSelectionRange(1, 1);
  fireEvent.click(screen.getByText('Tải ảnh lên'));
  choose();
  await screen.findByRole('img');
  expect(changed).toHaveBeenLastCalledWith('A[img:/app/new.jpg]B');
  vi.mocked(upload).mockRejectedValueOnce(new Error('Ảnh vượt quá 10 MB.'));
  fireEvent.click(screen.getByText('Đổi ảnh'));
  choose();
  await waitFor(() => expect(screen.getByText('Đổi ảnh')).toBeTruthy());
  expect(changed).toHaveBeenCalledTimes(1);
});
