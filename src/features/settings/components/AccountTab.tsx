import { useContext, useState, type SubmitEvent } from 'react';
import { Link } from '@tanstack/react-router';
import { CircleUserRound, Eye, EyeOff, KeyRound, LogOut, Shield } from 'lucide-react';
import { toast } from 'sonner';
import { authRequest, errorMessage } from '@/features/web-auth/auth-api';
import { WebAccount } from '@/shared/api/web-account';
import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';

interface AccountTabProps {
  showAdminLink?: boolean;
  onNavigate?: () => void;
}

export function AccountTab({ showAdminLink = false, onNavigate }: AccountTabProps) {
  const account = useContext(WebAccount);
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNext, setShowNext] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');

  if (!account) return null;

  async function handleChangePassword(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const currentPassword = String(data.get('currentPassword') ?? '');
    const newPassword = String(data.get('newPassword') ?? '');
    const confirmPassword = String(data.get('confirmPassword') ?? '');

    if (newPassword !== confirmPassword) {
      setError('Mật khẩu xác nhận không khớp.');
      setStatus('');
      return;
    }

    setSaving(true);
    setError('');
    setStatus('');
    try {
      await authRequest('/auth/change-password', 'POST', { currentPassword, newPassword });
      await account?.refresh();
      form.reset();
      const message = 'Đã đổi mật khẩu. Các phiên đăng nhập khác đã được thu hồi.';
      setStatus(message);
      toast.success(message);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setSaving(false);
    }
  }

  async function handleLogout() {
    setLoggingOut(true);
    setError('');
    try {
      await account?.logout();
    } catch (failure) {
      setError(errorMessage(failure));
      setLoggingOut(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] bg-[var(--surface-muted)] p-3.5">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--primary-soft)] text-[var(--primary-text)]">
            <CircleUserRound className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-[var(--text)]">{account.username}</p>
            <span className="mt-0.5 inline-flex items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--surface)] px-2 py-0.5 text-xs font-medium text-[var(--text-muted)]">
              {account.admin ? 'Quản trị' : 'Người dùng'}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {showAdminLink && account.admin && (
            <Button asChild size="sm" variant="outline">
              <Link to="/admin" onClick={onNavigate}>
                <Shield className="h-4 w-4" />
                Quản trị
              </Link>
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={loggingOut || saving}
            onClick={() => void handleLogout()}
          >
            <LogOut className="h-4 w-4" />
            {loggingOut ? 'Đang đăng xuất…' : 'Đăng xuất'}
          </Button>
        </div>
      </div>

      <form onSubmit={handleChangePassword} autoComplete="off" className="space-y-3">
        <div className="flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-[var(--primary-text)]" />
          <h3 className="text-sm font-semibold text-[var(--text)]">Đổi mật khẩu</h3>
        </div>
        <p className="text-xs text-[var(--text-muted)]">
          Mật khẩu mới cần dài 15–128 ký tự. Sau khi đổi, mọi phiên trên thiết bị khác sẽ tự động đăng xuất.
        </p>

        <div className="grid gap-1.5 text-sm">
          <label htmlFor="account-current-password" className="text-xs font-medium text-[var(--text)]">
            Mật khẩu hiện tại
          </label>
          <div className="relative">
            <Input
              id="account-current-password"
              name="currentPassword"
              type={showCurrent ? 'text' : 'password'}
              autoComplete="new-password"
              data-lpignore="true"
              data-1p-ignore="true"
              required
              maxLength={128}
              className="pr-10"
              disabled={saving}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="absolute right-0 top-0"
              aria-label={showCurrent ? 'Ẩn mật khẩu hiện tại' : 'Hiện mật khẩu hiện tại'}
              onClick={() => setShowCurrent((v) => !v)}
            >
              {showCurrent ? <EyeOff size={16} /> : <Eye size={16} />}
            </Button>
          </div>
        </div>

        <div className="grid gap-1.5 text-sm">
          <label htmlFor="account-new-password" className="text-xs font-medium text-[var(--text)]">
            Mật khẩu mới
          </label>
          <div className="relative">
            <Input
              id="account-new-password"
              name="newPassword"
              type={showNext ? 'text' : 'password'}
              autoComplete="new-password"
              required
              minLength={15}
              maxLength={128}
              className="pr-10"
              disabled={saving}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="absolute right-0 top-0"
              aria-label={showNext ? 'Ẩn mật khẩu mới' : 'Hiện mật khẩu mới'}
              onClick={() => setShowNext((v) => !v)}
            >
              {showNext ? <EyeOff size={16} /> : <Eye size={16} />}
            </Button>
          </div>
        </div>

        <div className="grid gap-1.5 text-sm">
          <label htmlFor="account-confirm-password" className="text-xs font-medium text-[var(--text)]">
            Xác nhận mật khẩu mới
          </label>
          <Input
            id="account-confirm-password"
            name="confirmPassword"
            type={showNext ? 'text' : 'password'}
            autoComplete="new-password"
            required
            minLength={15}
            maxLength={128}
            disabled={saving}
          />
        </div>

        {error && <p role="alert" className="text-xs font-medium text-[var(--destroy-text)]">{error}</p>}
        {status && <p role="status" className="text-xs font-medium text-[var(--success-text)]">{status}</p>}

        <Button type="submit" size="sm" disabled={saving || loggingOut}>
          {saving ? 'Đang cập nhật…' : 'Cập nhật mật khẩu'}
        </Button>
      </form>
    </div>
  );
}
