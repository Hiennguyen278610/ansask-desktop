import { mkdtempSync, writeFileSync, rmSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { hashPassword, resolvePbkdf2Iterations, toHex } from './password.ts';

const USAGE = `Cách dùng:
  node web-worker/bootstrap-admin.mjs [username] [tùy chọn]
  pnpm web:admin [username] [-- --remote --env <tên>]

Tùy chọn:
  --local                     Tạo admin trên D1 local (mặc định)
  --remote                    Tạo admin trên D1 remote của Cloudflare
  -e, --env <tên>             Wrangler environment (vd: staging, production)
  -c, --config <đường-dẫn>    Đường dẫn file wrangler.jsonc/toml tùy chọn
  --db <binding>              Tên binding D1 (mặc định: DB)
  --must-change-password      Ép đổi mật khẩu ở lần đăng nhập đầu (mặc định bật khi --remote)
  --no-must-change-password   Không ép đổi mật khẩu ở lần đăng nhập đầu
  --iterations <số>           Số vòng PBKDF2 (50000–100000, mặc định theo PBKDF2_ITERATIONS hoặc 100000)
  -y, --yes                   Tự động xác nhận prompt của Wrangler khi chạy --remote
  -h, --help                  Hiển thị hướng dẫn này`;

export function parseBootstrapArgs(argv, envVars = process.env) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      local: { type: 'boolean', default: false },
      remote: { type: 'boolean', default: false },
      env: { type: 'string', short: 'e' },
      config: { type: 'string', short: 'c' },
      db: { type: 'string', default: 'DB' },
      'must-change-password': { type: 'boolean' },
      'no-must-change-password': { type: 'boolean' },
      iterations: { type: 'string' },
      yes: { type: 'boolean', short: 'y', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });

  if (values.help) {
    return { help: true };
  }
  if (values.local && values.remote) {
    throw new Error('Không thể dùng đồng thời cả --local và --remote.');
  }
  if (values['must-change-password'] && values['no-must-change-password']) {
    throw new Error('Không thể dùng đồng thời --must-change-password và --no-must-change-password.');
  }
  if (positionals.length > 1) {
    throw new Error('Chỉ chấp nhận tối đa 1 tham số username.');
  }

  const username = (positionals[0] ?? 'admin').trim().toLowerCase();
  if (!/^[a-z0-9_.-]{3,48}$/.test(username)) {
    throw new Error('Tên đăng nhập cần 3–48 ký tự a–z, 0–9, dấu chấm, gạch ngang hoặc gạch dưới.');
  }

  const db = values.db.trim();
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(db)) {
    throw new Error('Tên binding D1 không hợp lệ.');
  }

  const envName = values.env?.trim();
  if (values.env !== undefined && !/^[A-Za-z0-9_-]{1,64}$/.test(envName ?? '')) {
    throw new Error('Tên Wrangler environment không hợp lệ.');
  }

  const remote = Boolean(values.remote);
  const mustChangePassword = values['must-change-password']
    ? true
    : values['no-must-change-password']
      ? false
      : remote;
  const iterations = resolvePbkdf2Iterations(values.iterations ?? envVars.PBKDF2_ITERATIONS);
  const persistence = remote ? undefined : envVars.ANSASK_LOCAL_STATE;

  return {
    help: false,
    username,
    remote,
    envName: envName || undefined,
    config: values.config?.trim() || undefined,
    db,
    mustChangePassword,
    iterations,
    yes: Boolean(values.yes),
    persistence: persistence || undefined,
  };
}

export function buildWranglerArgs(wranglerBin, options, sqlFile) {
  const args = [wranglerBin, 'd1', 'execute', options.db, options.remote ? '--remote' : '--local', '--file', sqlFile];
  if (options.envName) args.push('--env', options.envName);
  if (options.config) args.push('--config', options.config);
  if (options.remote && options.yes) args.push('--yes');
  if (!options.remote && options.persistence) args.push('--persist-to', options.persistence);
  return args;
}

async function main() {
  const options = parseBootstrapArgs(process.argv.slice(2));
  if (options.help) {
    console.log(USAGE);
    return;
  }

  const password = toHex(crypto.getRandomValues(new Uint8Array(24)));
  const hash = await hashPassword(password, options.iterations);
  const directory = mkdtempSync(join(tmpdir(), 'ansask-admin-'));
  const file = join(directory, 'bootstrap.sql');

  try {
    // The username is strictly validated above and generated values contain no SQL delimiters.
    // Repeated bootstrap attempts fail instead of replacing an existing admin.
    writeFileSync(
      file,
      `INSERT INTO users (id, username, password_hash, role, must_change_password)
  VALUES (CASE WHEN EXISTS (SELECT 1 FROM users WHERE role = 'admin') THEN NULL ELSE '${crypto.randomUUID()}' END,
    '${options.username}', '${hash}', 'admin', ${Number(options.mustChangePassword)});`,
      { mode: 0o600 },
    );

    const root = fileURLToPath(new URL('../', import.meta.url));
    const wrangler = join(root, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
    const args = buildWranglerArgs(wrangler, options, file);
    const interactive = options.remote && !options.yes;
    const result = spawnSync(process.execPath, args, {
      cwd: root,
      encoding: 'utf8',
      stdio: interactive ? 'inherit' : 'pipe',
    });

    if (result.status !== 0) {
      const target = options.remote
        ? `remote${options.envName ? ` (env: ${options.envName})` : ''}`
        : `local${options.envName ? ` (env: ${options.envName})` : ''}`;
      const detail = !interactive ? (result.stderr || result.stdout || '').trim() : '';
      throw new Error(
        `Không thể tạo admin trên D1 ${target}. Hãy đảm bảo đã chạy migration đầy đủ và DB chưa có admin nào.${detail ? `\n${detail}` : ''}`,
      );
    }

    const scopeLabel = options.remote
      ? `remote${options.envName ? ` (${options.envName})` : ''}`
      : `local${options.envName ? ` (${options.envName})` : ''}`;
    console.log(`Admin ${scopeLabel} · ${options.username}`);
    console.log(`Mật khẩu · ${password}`);
    if (options.mustChangePassword) {
      console.log('Lưu ý · Tài khoản sẽ được yêu cầu tự đặt mật khẩu mới ở lần đăng nhập đầu tiên.');
    }
  } finally {
    rmSync(file, { force: true });
    rmdirSync(directory);
  }
}

const isEntrypoint = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntrypoint) {
  await main();
}
