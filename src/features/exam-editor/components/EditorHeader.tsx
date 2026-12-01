import { ArrowLeft, Save } from 'lucide-react';
import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import { useEditorStore } from '../store/editor.store';

interface EditorHeaderProps {
  onBack: () => void;
  onSave: () => void;
  saving?: boolean;
  progress?: { received: number; total: number } | null;
}

export function EditorHeader({ onBack, onSave, saving, progress }: EditorHeaderProps) {
  const title = useEditorStore((s) => s.draft.title);
  const setTitle = useEditorStore((s) => s.setTitle);

  return (
    <header className="flex shrink-0 items-center gap-3 bg-[var(--surface)] px-4 pt-10 pb-3 md:h-14 md:py-0">
      <Button type="button" variant="ghost" size="icon" onClick={onBack} disabled={saving} title="Quay lại">
        <ArrowLeft className="h-4 w-4" />
      </Button>
      <Input
        value={title}
        disabled={saving}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="Tên bộ đề"
        className="flex-1"
      />
      <Button type="button" onClick={onSave} disabled={saving}>
        <Save className="h-4 w-4" />
        <span aria-live="polite">{saving ? (progress ? `Đang lưu ${progress.received}/${progress.total}` : 'Đang lưu…') : 'Lưu đề'}</span>
      </Button>
    </header>
  );
}
