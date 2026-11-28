export function clientIp(request: Request) {
  const value = request.headers.get('CF-Connecting-IP')?.toLowerCase() ?? '';
  if (!/^[a-f0-9.:]+$/.test(value) || (!value.includes(':') && !/^\d{1,3}(\.\d{1,3}){3}$/.test(value))) return 'local-or-unknown';
  const host = URL.parse(`http://${value.includes(':') ? `[${value}]` : value}`)?.hostname;
  if (!host) return 'local-or-unknown';
  if (!host.startsWith('[::ffff:')) return host;
  const [high, low] = host.slice(8, -1).split(':').map((part) => Number.parseInt(part, 16));
  return [high >> 8, high & 255, low >> 8, low & 255].join('.');
}

export async function reserveAttempt(db: D1Database, bucket: string, now: number, windows: readonly [number, number][]) {
  const predicates = windows.map(() => '(SELECT count(*) FROM auth_attempts WHERE bucket = ? AND attempted_at > ?) < ?');
  const result = await db.prepare(`INSERT INTO auth_attempts (bucket, attempted_at) SELECT ?, ? WHERE ${predicates.join(' AND ')}`)
    .bind(bucket, now, ...windows.flatMap(([seconds, limit]) => [bucket, now - seconds, limit])).run();
  if (result.meta.changes) return 0;
  return Math.max(1, await attemptRetryAfter(db, bucket, now, windows));
}

export async function attemptRetryAfter(db: D1Database, bucket: string, now: number, windows: readonly [number, number][]) {
  const rows = await db.prepare('SELECT attempted_at FROM auth_attempts WHERE bucket = ? AND attempted_at > ? ORDER BY attempted_at DESC')
    .bind(bucket, now - Math.max(...windows.map(([seconds]) => seconds))).all<{ attempted_at: number }>();
  return Math.max(0, ...windows.map(([seconds, limit]) => {
    const threshold = rows.results[limit - 1];
    return threshold ? threshold.attempted_at + seconds - now : 0;
  }));
}
