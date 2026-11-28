import type { ReactNode } from 'react';
import { ShieldCheck } from 'lucide-react';
import { LoginBackground } from './LoginBackground';
import { LoginThemeSwitch } from './LoginThemeSwitch';

export function LoginLayout({ children }: { children: ReactNode }) {
  return (
    <div className="h-full overflow-y-auto overscroll-y-contain">
      <main className="login-layout">
        <LoginBackground />

        {/* Compact branded hero shown on mobile/tablet (<= 860px) */}
        <header className="login-mobile-hero">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-sm">
                <img src="/logo.svg" alt="" aria-hidden="true" className="size-6" />
              </span>
              <div className="leading-tight">
                <div className="flex items-center gap-1.5">
                  <span className="text-base font-bold tracking-tight text-[var(--text)]">AnsAsk</span>
                  <span className="rounded-full bg-[var(--primary-soft)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--primary-text)]">
                    Web
                  </span>
                </div>
                <p className="text-xs text-[var(--text-muted)]">Không gian luyện đề riêng tư</p>
              </div>
            </div>
            <LoginThemeSwitch />
          </div>
        </header>

        {/* Elevated rounded bottom-sheet on mobile, crisp side panel on desktop */}
        <section className="login-panel">
          <header className="login-panel__desktop-header">
            <LoginThemeSwitch />
          </header>

          <div className="login-panel__handle" aria-hidden="true" />

          <div className="login-panel__sheet">
            {children}
          </div>

          <footer className="mt-8 flex items-center justify-center gap-1.5 pt-2 text-center text-xs text-[var(--text-subtle)]">
            <ShieldCheck size={14} className="shrink-0 text-[var(--primary-text)]" aria-hidden="true" />
            <span>Tài khoản nội bộ do quản trị viên cấp</span>
          </footer>
        </section>
      </main>
    </div>
  );
}
