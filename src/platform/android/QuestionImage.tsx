import { useEffect, useRef, useState } from 'react';
import { call } from '@/shared/api/client';
import { ImagePlus } from 'lucide-react';
import { toast } from 'sonner';
import { AutoGrowTextarea } from '@/shared/components/form/AutoGrowTextarea';
import { Button } from '@/shared/components/ui/button';
import { insertImage, splitImage, upload, validateImage } from './image';

function Picture({ path }: { path: string }) {
  const [src, setSrc] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    call<string>('read_image', { path, checkOnly: false }).then((encoded) => {
      if (active) {
        const ext = path.split('.').pop();
        const mime = ext === 'jpg' ? 'jpeg' : ext;
        setSrc(`data:image/${mime};base64,${encoded}`);
      }
    }).catch((err) => {
      if (active) setError(String(err));
    });
    return () => { active = false; };
  }, [path]);
  if (error) return <span role="alert">{error}</span>;
  if (!src) return <span>Đang tải ảnh…</span>;
  return <img src={src} alt="Hình minh họa câu hỏi"
    style={{ display: 'block', width: '100%', height: 'auto', marginBlock: 8 }}
    onError={() => setError('Không hiển thị được ảnh. Hãy chọn lại ảnh.')} />;
}

export function Content({ text }: { text: string }) {
  const image = splitImage(text);
  if (!image) return text;
  return <>{image.before}
    {image.path === 'upload' ? <span style={{ display: 'block' }}>Chưa thêm ảnh cho câu này</span>
      : <Picture key={image.path} path={image.path} />}
    {image.after}</>;
}

interface EditorProps {
  uid: string;
  text: string;
  onChange: (value: string) => void;
}

export function Editor({ uid, text, onChange }: EditorProps) {
  const input = useRef<HTMLInputElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const cursor = useRef(0);
  const [busy, setBusy] = useState(false);
  const image = splitImage(text);
  const problem = validateImage(text);

  async function choose(file?: File) {
    if (!file || busy) return;
    setBusy(true);
    try {
      const path = await upload(file);
      if (field.current?.value === text) onChange(insertImage(text, cursor.current, path));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  const button = <Button type="button" variant="outline" size="sm" disabled={busy || !!problem}
    onClick={() => {
      cursor.current = field.current?.selectionStart ?? text.length;
      input.current?.click();
    }}>
    <ImagePlus size={16} />
    {busy ? 'Đang lưu…' : image && image.path !== 'upload' ? 'Đổi ảnh' : 'Tải ảnh lên'}
  </Button>;

  return <div style={{ width: '100%', marginTop: 8, overflowWrap: 'anywhere' }}>
    <AutoGrowTextarea ref={field} data-question-uid={uid} value={text} readOnly={busy}
      placeholder="Nội dung câu hỏi" className="font-medium" onChange={e => onChange(e.target.value)} />
    <input ref={input} type="file" hidden accept="image/jpeg,image/png,image/webp,image/gif"
      onChange={e => {
        const file = e.target.files?.[0];
        e.target.value = '';
        void choose(file);
      }} />
    {problem ? <span role="alert">{problem}</span> : <>
      {image && <div style={{ whiteSpace: 'pre-wrap', marginBlock: 8 }}>
        {image.before}
        {image.path === 'upload' ? <div>{button}</div> : <Picture key={image.path} path={image.path} />}
        {image.after}
      </div>}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        {image?.path !== 'upload' && button}
        {image && <Button type="button" size="sm" variant="ghost" disabled={busy}
          onClick={() => onChange(image.before + image.after)}>Gỡ ảnh</Button>}
        <small>1 ảnh · Tối đa 10 MB</small>
      </div>
    </>}
  </div>;
}
