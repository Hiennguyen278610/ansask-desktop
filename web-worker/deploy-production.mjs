import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import ts from 'typescript';

export function validateProductionConfig(source) {
  const parsed = ts.parseConfigFileTextToJson('wrangler.jsonc', source);
  if (parsed.error) throw new Error('Không đọc được wrangler.jsonc.');
  const production = parsed.config?.env?.production;
  if (!production?.name) throw new Error('Thiếu env.production.name.');
  const origin = new URL(production.vars?.APP_ORIGIN ?? 'http://localhost');
  if (origin.protocol !== 'https:' || /(^|\.)(example\.(com|org|net)|example|localhost)$/.test(origin.hostname)) {
    throw new Error('Hãy điền APP_ORIGIN production thật trong wrangler.jsonc trước khi deploy.');
  }
  if (origin.hostname.endsWith('.workers.dev') && production.workers_dev !== true) {
    throw new Error('APP_ORIGIN dùng workers.dev nên env.production.workers_dev phải là true.');
  }
  const database = production.d1_databases?.find((item) => item.binding === 'DB');
  if (!database?.database_id || !database.database_name || /^00000000-0000-/.test(database.database_id)) {
    throw new Error('Database ID production vẫn là giá trị mẫu. Lấy Database ID của binding DB hiện có trên Cloudflare và điền vào env.production.d1_databases; không tạo database mới.');
  }
}

function main() {
  const root = fileURLToPath(new URL('../', import.meta.url));
  validateProductionConfig(readFileSync(join(root, 'wrangler.jsonc'), 'utf8'));
  if (process.argv.includes('--check')) {
    console.log('Cấu hình production đã qua kiểm tra.');
    return;
  }
  const wrangler = join(root, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
  for (const args of [
    ['d1', 'migrations', 'apply', 'DB', '--env', 'production', '--remote'],
    ['deploy', '--env', 'production'],
  ]) {
    const result = spawnSync(process.execPath, [wrangler, ...args], { cwd: root, stdio: 'inherit' });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(`Wrangler ${args[0]} thất bại; đã dừng triển khai.`);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(); }
  catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
