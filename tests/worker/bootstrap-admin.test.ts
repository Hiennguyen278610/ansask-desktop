import { describe, expect, it } from 'vitest';
import { buildWranglerArgs, parseBootstrapArgs } from '../../web-worker/bootstrap-admin.mjs';

describe('bootstrap-admin CLI parser', () => {
  it('defaults to local mode, admin username, 100k iterations, and no forced change', () => {
    const parsed = parseBootstrapArgs([], { ANSASK_LOCAL_STATE: 'D:/tmp/state' });
    expect(parsed).toEqual({
      help: false,
      username: 'admin',
      remote: false,
      envName: undefined,
      config: undefined,
      db: 'DB',
      mustChangePassword: false,
      iterations: 100_000,
      yes: false,
      persistence: 'D:/tmp/state',
    });

    const args = buildWranglerArgs('wrangler.js', parsed, '/tmp/bootstrap.sql');
    expect(args).toEqual([
      'wrangler.js',
      'd1',
      'execute',
      'DB',
      '--local',
      '--file',
      '/tmp/bootstrap.sql',
      '--persist-to',
      'D:/tmp/state',
    ]);
  });

  it('supports --remote, --env, --yes, --iterations and defaults mustChangePassword=true on remote', () => {
    const parsed = parseBootstrapArgs(
      ['Boss.Admin', '--remote', '--env', 'production', '--yes', '--iterations', '60000'],
      { ANSASK_LOCAL_STATE: 'D:/should-be-ignored' },
    );
    expect(parsed).toEqual({
      help: false,
      username: 'boss.admin',
      remote: true,
      envName: 'production',
      config: undefined,
      db: 'DB',
      mustChangePassword: true,
      iterations: 60_000,
      yes: true,
      persistence: undefined,
    });

    const args = buildWranglerArgs('wrangler.js', parsed, '/tmp/bootstrap.sql');
    expect(args).toEqual([
      'wrangler.js',
      'd1',
      'execute',
      'DB',
      '--remote',
      '--file',
      '/tmp/bootstrap.sql',
      '--env',
      'production',
      '--yes',
    ]);
  });

  it('allows overriding forced password change and rejects conflicting or invalid flags', () => {
    const remoteNoForce = parseBootstrapArgs(['root_admin', '--remote', '--no-must-change-password'], {});
    expect(remoteNoForce.mustChangePassword).toBe(false);

    expect(() => parseBootstrapArgs(['admin', '--local', '--remote'], {})).toThrow();
    expect(() => parseBootstrapArgs(['ab'], {})).toThrow();
    expect(() => parseBootstrapArgs(['bad name!'], {})).toThrow();
    expect(() => parseBootstrapArgs(['admin', '--env', 'bad env'], {})).toThrow();
    expect(() => parseBootstrapArgs(['a', 'b'], {})).toThrow();
  });
});
