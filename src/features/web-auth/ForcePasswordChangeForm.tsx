import { useState, type SubmitEvent } from 'react';
import { AlertCircle, Eye, EyeOff, KeyRound, Loader2, Lock, LogOut } from 'lucide-react';
import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import { authRequest, errorMessage } from './auth-api';
import { LoginLayout } from './LoginLayout';

const authInputClass =
  'h-12 rounded-xl border-[var(--border)] bg-[var(--surface-muted)]/60 pl-11 pr-12 text-[15px] transition-colors focus:bg-[var(--surface)] sm:h-11 sm:text-sm';

export function ForcePasswordChangeForm({
  username,
  onDone,
  onLogout,
}: {
  username: string;
  onDone: () => Promise<void>;
  onLogout: () => Promise<void>;
}) {
  const [showNext, setShowNext] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const newPassword = String(form.get('newPassword') ?? '');
    const confirmPassword = String(form.get('confirmPassword') ?? '');

    if (newPassword !== confirmPassword) {
      setError('Mật khẩu xác nhận không khớp.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      await authRequest('/auth/change-password', 'POST', { newPassword });
      await onDone();
    } catch (failure) {
      setError(errorMessage(failure));
      setSaving(false);
    }
  }

  async function handleLogout() {
    setLoggingOut(true);
    setError('');
    try {
      await onLogout();
    } catch (failure) {
      setError(errorMessage(failure));
      setLoggingOut(false);
    }
  }

  return (
    <LoginLayout>
      <div className="space-y-2">
        <span className="inline-flex size-11 items-center justify-center rounded-2xl bg-[var(--primary-soft)] text-[var(--primary-text)]">
          <KeyRound size={20} aria-hidden="true" />
        </span>
        <h1 className="pt-1 text-2xl font-bold tracking-tight text-[var(--text)] sm:text-3xl">
          Đặt mật khẩu mới
        </h1>
        <p className="text-sm leading-relaxed text-[var(--text-muted)]">
          Tài khoản <strong className="break-all font-semibold text-[var(--text)]">@{username}</strong> đang dùng mật khẩu tạm. Hãy tự đặt mật khẩu riêng (15–128 ký tự) để tiếp tục sử dụng.
        </p>
      </div>

      <form onSubmit={submit} className="mt-6 grid gap-4">
        {/* Anchors browser password manager to the exact signed-in username */}
        <input
          type="text"
          name="username"
          value={username}
          autoComplete="username"
          readOnly
          tabIndex={-1}
          aria-hidden="true"
          className="sr-only"
        />

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl bg-[var(--destroy-soft)] px-3.5 py-3 text-sm font-medium text-[var(--destroy-text)]"
          >
            <AlertCircle size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid gap-1.5">
          <label htmlFor="force-new-password" className="text-sm font-semibold text-[var(--text)]">
            Mật khẩu mới của bạn
          </label>
          <div className="relative">
            <Lock
              size={18}
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[var(--text-subtle)]"
            />
            <Input
              id="force-new-password"
              name="newPassword"
              type={showNext ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder="Tối thiểu 15 ký tự"
              required
              minLength={15}
              maxLength={128}
              disabled={saving || loggingOut}
              className={authInputClass}
            />
            <button
              type="button"
              aria-label={showNext ? 'Ẩn mật khẩu mới' : 'Hiện mật khẩu mới'}
              onClick={() => setShowNext((v) => !v)}
              className="absolute top-1/2 right-1.5 grid size-9 -translate-y-1/2 cursor-pointer place-items-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text)] focus-visible:outline-2 focus-visible:outline-[var(--primary)]"
            >
              {showNext ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
            </button>
          </div>
          <p className="text-xs text-[var(--text-subtle)]">Phải khác mật khẩu tạm vừa dùng để đăng nhập.</p>
        </div>

        <div className="grid gap-1.5">
          <label htmlFor="force-confirm-password" className="text-sm font-semibold text-[var(--text)]">
            Xác nhận mật khẩu mới
          </label>
          <div className="relative">
            <Lock
              size={18}
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[var(--text-subtle)]"
            />
            <Input
              id="force-confirm-password"
              name="confirmPassword"
              type={showNext ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder="Nhập lại mật khẩu mới"
              required
              minLength={15}
              maxLength={128}
              disabled={saving || loggingOut}
              className={`${authInputClass} pr-4`}
            />
          </div>
        </div>

        <Button
          type="submit"
          size="lg"
          disabled={saving || loggingOut}
          className="mt-1 h-12 w-full rounded-xl text-[15px] font-bold active:scale-[0.99] sm:h-11 sm:text-sm"
        >
          {saving && <Loader2 size={18} className="animate-spin" aria-hidden="true" />}
          {saving ? 'Đang cập nhật…' : 'Lưu mật khẩu mới & vào ứng dụng'}
        </Button>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={saving || loggingOut}
          onClick={() => void handleLogout()}
          className="justify-self-center text-[var(--text-muted)]"
        >
          <LogOut size={15} aria-hidden="true" />
          {loggingOut ? 'Đang đăng xuất…' : 'Đăng xuất'}
        </Button>
      </form>
    </LoginLayout>
  );
}
