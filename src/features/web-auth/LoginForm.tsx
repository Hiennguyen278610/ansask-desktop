import { useState, type SubmitEvent } from 'react';
import { AlertCircle, CheckCircle2, Eye, EyeOff, KeyRound, Loader2, Lock, UserRound } from 'lucide-react';
import { sanitizeNextPath } from '@/domain/login-redirect';
import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import { authRequest, errorMessage } from './auth-api';
import { RecoveryForm } from './RecoveryForm';
import { LoginLayout } from './LoginLayout';

const authInputClass =
  'h-12 rounded-xl border-[var(--border)] bg-[var(--surface-muted)]/60 pl-11 pr-4 text-[15px] transition-colors focus:bg-[var(--surface)] sm:h-11 sm:text-sm';

export function LoginForm() {
  const [showPassword, setShowPassword] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [recovering, setRecovering] = useState(false);
  const [reset, setReset] = useState(false);

  async function login(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError('');
    try {
      await authRequest('/auth/login', 'POST', { username: form.get('username'), password: form.get('password') });
      const next = sanitizeNextPath(new URLSearchParams(window.location.search).get('next'));
      window.location.replace(next);
    } catch (failure) {
      setError(errorMessage(failure));
      setPending(false);
    }
  }

  return (
    <LoginLayout>
      <div className="space-y-2">
        <span className="inline-flex size-11 items-center justify-center rounded-2xl bg-[var(--primary-soft)] text-[var(--primary-text)]">
          {recovering ? <KeyRound size={20} aria-hidden="true" /> : <Lock size={20} aria-hidden="true" />}
        </span>
        <h1 className="pt-1 text-2xl font-bold tracking-tight text-[var(--text)] sm:text-3xl">
          {recovering ? 'Khôi phục mật khẩu' : 'Chào mừng trở lại'}
        </h1>
        <p className="text-sm leading-relaxed text-[var(--text-muted)]">
          {recovering
            ? 'Nhập tên đăng nhập để nhận mã OTP 6 chữ số qua email khôi phục.'
            : 'Đăng nhập bằng tài khoản được cấp để tiếp tục luyện đề.'}
        </p>
      </div>

      {recovering ? (
        <RecoveryForm back={(success) => { setReset(Boolean(success)); setRecovering(false); }} />
      ) : (
        <form onSubmit={login} className="mt-6 grid gap-4">
          {reset && (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-xl bg-[var(--success-soft)] px-3.5 py-3 text-sm font-medium text-[var(--success-text)]"
            >
              <CheckCircle2 size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>Đã đổi mật khẩu thành công. Hãy đăng nhập lại.</span>
            </div>
          )}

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
            <label htmlFor="login-username" className="text-sm font-semibold text-[var(--text)]">
              Tên đăng nhập
            </label>
            <div className="relative">
              <UserRound
                size={18}
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[var(--text-subtle)]"
              />
              <Input
                id="login-username"
                name="username"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                placeholder="Nhập tên đăng nhập"
                required
                maxLength={48}
                className={authInputClass}
                disabled={pending}
              />
            </div>
          </div>

          <div className="grid gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="login-password" className="text-sm font-semibold text-[var(--text)]">
                Mật khẩu
              </label>
              <button
                type="button"
                disabled={pending}
                onClick={() => { setError(''); setRecovering(true); }}
                className="cursor-pointer rounded-md px-1 py-0.5 text-xs font-semibold text-[var(--primary-text)] transition-opacity hover:underline focus-visible:outline-2 focus-visible:outline-[var(--primary)] disabled:opacity-50"
              >
                Quên mật khẩu?
              </button>
            </div>
            <div className="relative">
              <Lock
                size={18}
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[var(--text-subtle)]"
              />
              <Input
                id="login-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="Nhập mật khẩu"
                required
                maxLength={128}
                className={`${authInputClass} pr-12`}
                disabled={pending}
              />
              <button
                type="button"
                aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                onClick={() => setShowPassword(!showPassword)}
                className="absolute top-1/2 right-1.5 grid size-9 -translate-y-1/2 cursor-pointer place-items-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text)] focus-visible:outline-2 focus-visible:outline-[var(--primary)]"
              >
                {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
              </button>
            </div>
          </div>

          <Button
            type="submit"
            size="lg"
            disabled={pending}
            className="mt-2 h-12 w-full rounded-xl text-[15px] font-bold active:scale-[0.99] sm:h-11 sm:text-sm"
          >
            {pending && <Loader2 size={18} className="animate-spin" aria-hidden="true" />}
            {pending ? 'Đang đăng nhập…' : 'Đăng nhập'}
          </Button>
        </form>
      )}
    </LoginLayout>
  );
}
