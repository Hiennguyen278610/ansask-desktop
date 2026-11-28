export function sanitizeNextPath(raw: string | null | undefined): string {
  if (!raw) return '/';
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/')) return '/';
  if (trimmed.startsWith('//') || trimmed.startsWith('/\\')) return '/';
  for (let i = 0; i < trimmed.length; i++) {
    const code = trimmed.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return '/';
  }
  try {
    const parsed = new URL(trimmed, 'https://ansask.invalid');
    if (parsed.origin !== 'https://ansask.invalid') return '/';
    if (parsed.pathname === '/login' || parsed.pathname.startsWith('/login/')) return '/';
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return '/';
  }
}

export function buildLoginUrl(currentPathAndSearch: string): string {
  const safeNext = sanitizeNextPath(currentPathAndSearch);
  return safeNext === '/' ? '/login' : `/login?next=${encodeURIComponent(safeNext)}`;
}
