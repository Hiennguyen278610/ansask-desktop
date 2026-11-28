import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, ArrowRight, CircleUserRound, LogOut } from 'lucide-react';
import { buildLoginUrl, sanitizeNextPath } from '@/domain/login-redirect';
import { Button } from '@/shared/components/ui/button';
import { WebAccount, webPermissionDeniedEvent } from '@/shared/api/web-account';
import { queryClient } from '@/app/query-client';
import { AuthError, authRequest, errorMessage, type SessionExpiry, type SessionUser } from './auth-api';
import { ForcePasswordChangeForm } from './ForcePasswordChangeForm';
import { LoginForm } from './LoginForm';
import { LoginLayout } from './LoginLayout';

const DesktopRoutes = lazy(async () => {
  const [{ RouterProvider }, { router }] = await Promise.all([import('@tanstack/react-router'), import('@/app/router')]);
  return { default: () => <RouterProvider router={router} /> };
});

export default function WebAuthApp() {
  const [user, setUser] = useState<SessionUser | null | undefined>(undefined);
  const [deadline, setDeadline] = useState(0);
  const [error, setError] = useState('');
  const [loggingOut, setLoggingOut] = useState(false);
  const generation = useRef(0);
  const lastUserId = useRef<string | undefined>(undefined);
  const permissionState = useRef<string | undefined>(undefined);
  const isLogin = window.location.pathname === '/login';
  const isAdmin = window.location.pathname === '/admin';
  const beginRequest = useCallback(() => ++generation.current, []);

  const refresh = useCallback(async () => {
    const request = beginRequest();
    try {
      const current = await authRequest<SessionUser>('/auth/me');
      if (request !== generation.current) return;
      if (lastUserId.current && lastUserId.current !== current.id) {
        window.location.reload();
        return;
      }
      lastUserId.current = current.id;
      const access = `${current.role}:${current.permissions}`;
      if (permissionState.current && access !== permissionState.current) {
        queryClient.removeQueries({
          predicate: (query) => ['trash', 'review', 'attempts'].some((key) => query.queryKey.includes(key)),
        });
      }
      permissionState.current = access;
      if (isAdmin && current.role !== 'admin') window.location.replace('/');
      else {
        setUser(current);
        setDeadline(Date.now() + (current.expiresAt - current.serverNow) * 1000);
      }
      setError('');
    } catch (failure) {
      if (request !== generation.current) return;
      if (failure instanceof AuthError && failure.status === 401) {
        if (!isLogin) {
          window.location.replace(buildLoginUrl(`${window.location.pathname}${window.location.search}`));
        }
        setUser(null);
        setError('');
        return;
      }
      setUser(undefined);
      setError(errorMessage(failure));
    }
  }, [beginRequest, isAdmin, isLogin]);

  useEffect(() => {
    const check = () => { void refresh(); };
    check();
    window.addEventListener('focus', check);
    window.addEventListener('pageshow', check);
    window.addEventListener(webPermissionDeniedEvent, check);
    const timer = window.setInterval(check, 60_000);
    return () => {
      beginRequest();
      window.removeEventListener('focus', check);
      window.removeEventListener('pageshow', check);
      window.removeEventListener(webPermissionDeniedEvent, check);
      window.clearInterval(timer);
    };
  }, [beginRequest, refresh]);

  const userId = user?.id;
  useEffect(() => {
    if (!userId || !deadline) return;
    const timer = window.setTimeout(() => void refresh(), Math.max(1000, deadline - Date.now()));
    return () => window.clearTimeout(timer);
  }, [deadline, refresh, userId]);

  useEffect(() => {
    if (!userId) return;
    const interval = 15_000;
    let sentAt = -interval;
    let timer: number | undefined;
    let disposed = false;
    async function recordActivity() {
      timer = undefined;
      sentAt = performance.now();
      try {
        const expiry = await authRequest<SessionExpiry>('/auth/activity', 'POST');
        if (!disposed) setDeadline(Date.now() + (expiry.expiresAt - expiry.serverNow) * 1000);
      } catch (failure) {
        if (!disposed && failure instanceof AuthError && failure.status === 401) void refresh();
      }
    }
    function activity(event: Event) {
      if (!event.isTrusted || timer !== undefined) return;
      const wait = interval - (performance.now() - sentAt);
      if (wait <= 0) void recordActivity();
      else timer = window.setTimeout(() => void recordActivity(), wait);
    }
    const events = ['pointerdown', 'keydown', 'wheel', 'touchstart'];
    for (const name of events) window.addEventListener(name, activity, { passive: true });
    return () => {
      disposed = true;
      if (timer !== undefined) window.clearTimeout(timer);
      for (const name of events) window.removeEventListener(name, activity);
    };
  }, [refresh, userId]);

  const logout = useCallback(async () => {
    setLoggingOut(true);
    setError('');
    try {
      await authRequest('/auth/logout', 'POST');
    } catch (failure) {
      if (!(failure instanceof AuthError && failure.status === 401)) {
        setError(errorMessage(failure));
        setLoggingOut(false);
        throw failure;
      }
    }
    window.location.replace('/login');
  }, []);

  if (isLogin && user === null) return <LoginForm />;
  if (!user) return (
    <main className="grid h-full place-content-center gap-3 p-5 text-center">
      <p role="status">{error || 'Đang kiểm tra phiên…'}</p>
      {error && <Button onClick={() => void refresh()}>Thử lại</Button>}
    </main>
  );

  if (user.mustChangePassword) {
    const next = sanitizeNextPath(new URLSearchParams(window.location.search).get('next'));
    return (
      <ForcePasswordChangeForm
        username={user.username}
        onDone={async () => {
          if (isLogin) {
            window.location.replace(next);
            return;
          }
          await refresh();
        }}
        onLogout={logout}
      />
    );
  }

  if (isLogin) {
    const next = sanitizeNextPath(new URLSearchParams(window.location.search).get('next'));
    return (
      <LoginLayout>
        <div className="space-y-2">
          <span className="inline-flex size-11 items-center justify-center rounded-2xl bg-[var(--primary-soft)] text-[var(--primary-text)]">
            <CircleUserRound size={22} aria-hidden="true" />
          </span>
          <h1 className="pt-1 text-2xl font-bold tracking-tight text-[var(--text)] sm:text-3xl">
            Đã đăng nhập
          </h1>
          <p className="text-sm text-[var(--text-muted)]">
            Phiên hiện tại đang dùng tài khoản{' '}
            <strong className="break-all font-semibold text-[var(--text)]">@{user.username}</strong>
          </p>
        </div>

        <div className="mt-6 grid gap-3">
          <Button asChild size="lg" className="h-12 w-full rounded-xl text-[15px] font-bold sm:h-11 sm:text-sm">
            <a href={next}>
              {next === '/' ? 'Vào trang chủ' : 'Tiếp tục'}
              <ArrowRight size={17} aria-hidden="true" />
            </a>
          </Button>
          <Button
            size="lg"
            variant="outline"
            className="h-12 w-full rounded-xl text-[15px] sm:h-11 sm:text-sm"
            onClick={() => void logout().catch(() => undefined)}
            disabled={loggingOut}
          >
            <LogOut size={17} aria-hidden="true" />
            {loggingOut ? 'Đang đăng xuất…' : 'Đăng xuất'}
          </Button>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2.5 rounded-xl bg-[var(--destroy-soft)] px-3.5 py-3 text-sm font-medium text-[var(--destroy-text)]"
          >
            <AlertCircle size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}
      </LoginLayout>
    );
  }

  return (
    <WebAccount.Provider value={{ username: user.username, admin: user.role === 'admin', permissions: user.permissions, refresh, logout }}>
      <Suspense fallback={null}><DesktopRoutes /></Suspense>
    </WebAccount.Provider>
  );
}
