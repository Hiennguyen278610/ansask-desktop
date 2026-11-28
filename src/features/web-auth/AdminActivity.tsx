import { useEffect, useState } from 'react';
import { Button } from '@/shared/components/ui/button';
import { authRequest, errorMessage } from './auth-api';

type Module = 'sessions' | 'recovery';
type Entry = { id: string; username: string; expiresAt: number; current?: number; attempts?: number };

const labels = {
  sessions: { action: 'Thu hồi phiên', empty: 'Không có phiên đang hoạt động.' },
  recovery: { action: 'Hủy mã', empty: 'Không có yêu cầu khôi phục đang chờ.' },
};

export function AdminActivity({ module, onAuthChange }: { module: Module; onAuthChange: () => Promise<void> }) {
  const [entries, setEntries] = useState<Entry[]>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const endpoint = `/admin/${module}`;

  useEffect(() => {
    let active = true;
    void authRequest<Entry[]>(endpoint).then((data) => {
      if (active) setEntries(data);
    }).catch((failure: unknown) => {
      if (active) setError(errorMessage(failure));
    });
    return () => { active = false; };
  }, [endpoint]);

  async function update(entry?: Entry) {
    setBusy(true);
    setError('');
    try {
      if (entry) {
        await authRequest(`${endpoint}/${entry.id}`, 'DELETE');
        setEntries((current) => current?.filter(({ id }) => id !== entry.id));
        if (entry.current) await onAuthChange();
      } else {
        setEntries(await authRequest<Entry[]>(endpoint));
      }
    } catch (failure) {
      setError(errorMessage(failure));
      await onAuthChange();
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-8 rounded-[var(--radius-lg)] border bg-[var(--surface)] p-5 sm:p-7">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold">{module === 'sessions' ? 'Phiên đang hoạt động' : 'Yêu cầu khôi phục đang chờ'}</h2>
        <Button variant="outline" disabled={busy} onClick={() => void update()}>Làm mới</Button>
      </div>
      {error && <p role="alert" className="mb-4 text-sm text-[var(--primary-text)]">{error}</p>}
      {!entries && !error && <p role="status" className="text-sm">Đang tải…</p>}
      {entries?.length === 0 && <p className="text-sm">{labels[module].empty}</p>}
      {entries?.map((entry) => (
        <div key={entry.id} className="flex flex-wrap items-center justify-between gap-3 border-t py-4">
          <div>
            <strong className="break-all text-sm">{entry.username}{entry.current ? ' · Phiên của bạn' : ''}</strong>
            <p className="text-xs text-[var(--text-muted)]">Hết hạn lúc {new Date(entry.expiresAt * 1000).toLocaleString('vi-VN')}</p>
            {entry.attempts !== undefined && <p className="text-xs text-[var(--text-muted)]">Đã nhập mã {entry.attempts}/5 lượt</p>}
          </div>
          <Button variant="outline" disabled={busy} onClick={() => void update(entry)}>{labels[module].action}</Button>
        </div>
      ))}
    </section>
  );
}
