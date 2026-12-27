import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { call } from '@/shared/api/client';
import { Check, ImagePlus, Pencil, X } from 'lucide-react';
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

  const [editing, setEditing] = useState(false);
  const latest = useRef(text);
  useLayoutEffect(() => { latest.current = text; }, [text]);

  async function choose(file?: File) {
    if (!file || busy) return;
    setBusy(true);
    try {
      const path = await upload(file);
      if (input.current && latest.current === text) {
        onChange(insertImage(text, cursor.current, path));
        setEditing(false);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  function pick() {
    cursor.current = field.current?.selectionStart ?? text.length;
    input.current?.click();
  }

  if (problem) {
    return <div role="alert">
      Cú pháp ảnh không hợp lệ. Kiểm tra phần TXT / JSON hoặc
      <Button type="button" size="sm" variant="ghost"
        onClick={() => onChange(text.replace(/\[img:[^\]\r\n]*(?:\]|$)/gm, ''))}>
        Gỡ thẻ ảnh
      </Button>
    </div>;
  }

  const before = image?.before ?? text;
  const after = image?.after ?? '';
  const tag = text.slice(before.length, text.length - after.length);
  const attached = image && image.path !== 'upload';

  function segment(side: 'before' | 'after') {
    const first = side === 'before';
    const value = first ? before : after;
    if (!editing) return value && <div style={{ whiteSpace: 'pre-wrap' }}>{value}</div>;
    const label = first ? 'Nội dung câu hỏi' : 'Nội dung sau ảnh';
    return <AutoGrowTextarea ref={first ? field : undefined} autoFocus={first}
      aria-label={label} placeholder={label} value={value} readOnly={busy}
      className="font-medium" style={{ border: 0, paddingInline: 0 }}
      onChange={e => onChange(first ? e.target.value + tag + after : before + tag + e.target.value)} />;
  }

  return <div style={{ marginTop: 8, overflowWrap: 'anywhere' }} className="text-sm font-medium">
    <input ref={input} type="file" hidden accept="image/jpeg,image/png,image/webp,image/gif"
      onChange={e => {
        const file = e.target.files?.[0];
        e.target.value = '';
        void choose(file);
      }} />
    {segment('before')}
    {attached && <Picture key={image.path} path={image.path} />}
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBlock: 8, flexWrap: 'wrap' }}>
      <Button type="button" variant="outline" size="sm" disabled={busy} onClick={pick}
        title="Tối đa 1 ảnh, 10 MB"
        style={image && !attached ? { flex: 1, height: 52, borderStyle: 'dashed' } : undefined}>
        <ImagePlus size={16} />
        {busy ? 'Đang lưu…' : attached ? 'Đổi ảnh' : 'Tải ảnh lên'}
      </Button>
      {image && <Button type="button" size="sm" variant="ghost" disabled={busy}
        onClick={() => onChange(before + after)}>
        <X size={16} /> Gỡ ảnh
      </Button>}
      {!image && <small>1 ảnh · Tối đa 10 MB</small>}
    </div>
    {image && segment('after')}
    <Button type="button" data-question-uid={uid} size="sm" variant="secondary"
      disabled={busy} onClick={() => setEditing(!editing)} style={{ marginTop: 6 }}>
      {editing ? <><Check size={15} /> Xong</> :
        <><Pencil size={15} />{text ? 'Sửa nội dung' : 'Thêm nội dung câu hỏi'}</>}
    </Button>
  </div>;
}
