import { Monitor, Moon, Sun } from 'lucide-react';
import { useSettingsStore, type ThemeMode } from '@/features/settings/store/settings.store';

const themes = [
  { value: 'light', label: 'Giao diện sáng', Icon: Sun },
  { value: 'dark', label: 'Giao diện tối', Icon: Moon },
  { value: 'system', label: 'Theo hệ thống', Icon: Monitor },
] as const satisfies ReadonlyArray<{ value: ThemeMode; label: string; Icon: typeof Sun }>;

export function LoginThemeSwitch() {
  const theme = useSettingsStore((state) => state.theme);
  const setTheme = useSettingsStore((state) => state.setTheme);

  return (
    <div
      role="group"
      aria-label="Chọn giao diện"
      className="inline-flex rounded-full border border-[var(--border)] bg-[var(--surface)]/80 p-1 shadow-xs backdrop-blur-sm"
    >
      {themes.map(({ value, label, Icon }) => (
        <button
          key={value}
          type="button"
          aria-label={label}
          aria-pressed={theme === value}
          title={label}
          onClick={() => setTheme(value)}
          className="grid size-8 cursor-pointer place-items-center rounded-full text-[var(--text-muted)] transition-colors hover:text-[var(--text)] focus-visible:outline-2 focus-visible:outline-[var(--primary)] aria-pressed:bg-[var(--primary-soft)] aria-pressed:text-[var(--primary-text)] sm:size-9"
        >
          <Icon size={16} aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}
