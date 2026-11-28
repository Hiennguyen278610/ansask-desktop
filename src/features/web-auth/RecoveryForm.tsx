import { useState, type SubmitEvent } from 'react';
import { AlertCircle, ArrowLeft, Eye, EyeOff, Hash, Loader2, Lock, Mail, RotateCcw, UserRound } from 'lucide-react';
import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import { authRequest, errorMessage } from './auth-api';

const authInputClass =
  'h-12 rounded-xl border-[var(--border)] bg-[var(--surface-muted)]/60 pl-11 pr-4 text-[15px] transition-colors focus:bg-[var(--surface)] sm:h-11 sm:text-sm';

export function RecoveryForm({ back }: { back: (success?: boolean) => void }) {
  const [username, setUsername] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [preview, setPreview] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      if (codeSent) {
        await authRequest('/auth/reset-password', 'POST', { username, code: data.get('code'), password: data.get('password') });
        back(true);
      } else {
        const response = await authRequest<{ delivery: 'preview' | 'email' }>('/auth/forgot-password', 'POST', { username });
        setPreview(response.delivery === 'preview');
        setCodeSent(true);
      }
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-6 grid gap-4">
      <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-muted)]">
        <span className="rounded-full bg-[var(--primary-soft)] px-2.5 py-0.5 text-[var(--primary-text)]">
          Bước {codeSent ? '2' : '1'}/2
        </span>
        <span>{codeSent ? 'Xác nhận mã & tạo mật khẩu mới' : 'Xác minh tài khoản'}</span>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl bg-[var(--destroy-soft)] px-3.5 py-3 text-sm font-medium text-[var(--destroy-text)]"
        >
          <AlertCircle size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {codeSent ? (
        <>
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/60 px-3.5 py-3 text-xs leading-relaxed text-[var(--text-muted)]"
          >
            <Mail size={16} className="mt-0.5 shrink-0 text-[var(--primary-text)]" aria-hidden="true" />
            <span>
              {preview
                ? 'Bản local dùng hộp thư mô phỏng của Wrangler. Nếu tài khoản có email khôi phục, xem mã OTP trong terminal chạy Worker.'
                : 'Nếu tài khoản có email khôi phục, mã OTP đã được gửi tới hộp thư đó. Nếu bạn vừa yêu cầu trong 10 phút qua, hãy dùng mã trước đó.'}
            </span>
          </div>

          <div className="grid gap-1.5">
            <label htmlFor="recovery-code" className="text-sm font-semibold text-[var(--text)]">
              Mã xác thực (6 chữ số)
            </label>
            <div className="relative">
              <Hash
                size={18}
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[var(--text-subtle)]"
              />
              <Input
                id="recovery-code"
                name="code"
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
                autoComplete="one-time-code"
                placeholder="000000"
                required
                disabled={busy}
                className={`${authInputClass} font-mono text-base font-bold tracking-[0.35em]`}
              />
            </div>
          </div>

          <div className="grid gap-1.5">
            <label htmlFor="recovery-password" className="text-sm font-semibold text-[var(--text)]">
              Mật khẩu mới
            </label>
            <div className="relative">
              <Lock
                size={18}
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[var(--text-subtle)]"
              />
              <Input
                id="recovery-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="Tối thiểu 15 ký tự"
                minLength={15}
                maxLength={128}
                required
                disabled={busy}
                className={`${authInputClass} pr-12`}
              />
              <button
                type="button"
                aria-label={showPassword ? 'Ẩn mật khẩu mới' : 'Hiện mật khẩu mới'}
                onClick={() => setShowPassword(!showPassword)}
                className="absolute top-1/2 right-1.5 grid size-9 -translate-y-1/2 cursor-pointer place-items-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text)] focus-visible:outline-2 focus-visible:outline-[var(--primary)]"
              >
                {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
              </button>
            </div>
            <p className="text-xs text-[var(--text-subtle)]">Dài 15–128 ký tự. Đổi xong sẽ đăng xuất mọi phiên cũ.</p>
          </div>
        </>
      ) : (
        <div className="grid gap-1.5">
          <label htmlFor="recovery-username" className="text-sm font-semibold text-[var(--text)]">
            Tên đăng nhập
          </label>
          <div className="relative">
            <UserRound
              size={18}
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[var(--text-subtle)]"
            />
            <Input
              id="recovery-username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="Nhập tên đăng nhập cần khôi phục"
              required
              maxLength={48}
              disabled={busy}
              className={authInputClass}
            />
          </div>
        </div>
      )}

      <Button
        type="submit"
        size="lg"
        disabled={busy}
        className="mt-1 h-12 w-full rounded-xl text-[15px] font-bold active:scale-[0.99] sm:h-11 sm:text-sm"
      >
        {busy && <Loader2 size={18} className="animate-spin" aria-hidden="true" />}
        {codeSent ? 'Đặt mật khẩu mới' : 'Gửi mã qua email'}
      </Button>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={busy}
          onClick={() => back()}
          className="text-[var(--text-muted)]"
        >
          <ArrowLeft size={15} aria-hidden="true" />
          Quay lại đăng nhập
        </Button>

        {codeSent && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={() => { setCodeSent(false); setError(''); }}
            className="text-[var(--primary-text)]"
          >
            <RotateCcw size={14} aria-hidden="true" />
            Gửi lại mã
          </Button>
        )}
      </div>
    </form>
  );
}
