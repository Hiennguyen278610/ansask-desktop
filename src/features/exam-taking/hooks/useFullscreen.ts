import { useCallback, useEffect, useState } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { isMobilePlatform } from '@/shared/hooks/useMobile';

type FullscreenDoc = Document & {
  webkitFullscreenElement?: Element | null;
  webkitFullscreenEnabled?: boolean;
  webkitExitFullscreen?: () => Promise<void> | void;
};

type FullscreenEl = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};

export function isWebFullscreenSupported(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as FullscreenDoc;
  const el = document.documentElement as FullscreenEl;
  const enabled = doc.fullscreenEnabled ?? doc.webkitFullscreenEnabled ?? true;
  return Boolean(enabled && (typeof el.requestFullscreen === 'function' || typeof el.webkitRequestFullscreen === 'function'));
}

export function isWebFullscreenActive(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as FullscreenDoc;
  return Boolean(doc.fullscreenElement ?? doc.webkitFullscreenElement);
}

function isNarrowMobileViewport(): boolean {
  if (typeof window === 'undefined') return false;
  return isMobilePlatform() || (typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 767px)').matches);
}

/**
 * Call synchronously inside a user click/submit handler on Web BEFORE any `await`
 * so browsers honor user-gesture requirements for Fullscreen API.
 * Skips automatic fullscreen on mobile viewports (which breaks mobile framing/zoom);
 * pass `force = true` when invoked explicitly from the toggle button.
 */
export function enterWebFullscreen(force = false): void {
  if (import.meta.env.MODE !== 'web' || !isWebFullscreenSupported() || isWebFullscreenActive()) return;
  if (!force && isNarrowMobileViewport()) return;
  const el = document.documentElement as FullscreenEl;
  try {
    const result =
      typeof el.requestFullscreen === 'function'
        ? el.requestFullscreen()
        : el.webkitRequestFullscreen?.();
    void Promise.resolve(result).catch(() => {
      // Browsers may reject if user gesture expired or policy blocks fullscreen.
    });
  } catch {
    // Ignore unsupported / blocked fullscreen attempts gracefully.
  }
}

export function exitWebFullscreen(): void {
  if (import.meta.env.MODE !== 'web' || !isWebFullscreenActive()) return;
  const doc = document as FullscreenDoc;
  try {
    const result =
      typeof doc.exitFullscreen === 'function'
        ? doc.exitFullscreen()
        : doc.webkitExitFullscreen?.();
    void Promise.resolve(result).catch(() => {
      // Ignore if document already exited fullscreen.
    });
  } catch {
    // Ignore exit errors.
  }
}

export function useFullscreen() {
  const isWeb = import.meta.env.MODE === 'web';
  const [isFullscreen, setIsFullscreen] = useState(() => (isWeb ? isWebFullscreenActive() : false));
  const isSupported = isWeb && isWebFullscreenSupported();

  useEffect(() => {
    if (isWeb) {
      const sync = () => setIsFullscreen(isWebFullscreenActive());
      document.addEventListener('fullscreenchange', sync);
      document.addEventListener('webkitfullscreenchange', sync);
      // Best-effort attempt if navigated directly without prior click gesture
      enterWebFullscreen();
      sync();
      return () => {
        document.removeEventListener('fullscreenchange', sync);
        document.removeEventListener('webkitfullscreenchange', sync);
        exitWebFullscreen();
      };
    }

    if (isMobilePlatform()) return;
    let active = true;
    const setFs = async (flag: boolean) => {
      try {
        await getCurrentWindow().setFullscreen(flag);
      } catch {
        // Ignore when running outside Tauri webview (e.g., browser dev preview)
      }
    };
    if (active) void setFs(true);
    return () => {
      active = false;
      void setFs(false);
    };
  }, [isWeb]);

  const toggleFullscreen = useCallback(() => {
    if (!isWeb) return;
    if (isWebFullscreenActive()) exitWebFullscreen();
    else enterWebFullscreen(true);
  }, [isWeb]);

  return { isFullscreen, isSupported, toggleFullscreen };
}
