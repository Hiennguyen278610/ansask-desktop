import { describe, expect, it } from 'vitest';
import { validateProductionConfig } from '../../web-worker/deploy-production.mjs';

function config(overrides: Record<string, unknown> = {}) {
  return JSON.stringify({ env: { production: {
    name: 'ansask', workers_dev: true,
    vars: { APP_ORIGIN: 'https://ansask.hyan05.workers.dev' },
    d1_databases: [{ binding: 'DB', database_name: 'existing-production', database_id: 'f98f6b88-56f7-41ab-a60b-9c9a9a9a9a9a' }],
    ...overrides,
  } } });
}

describe('production deployment config', () => {
  it('accepts JSONC with real origin and D1 configuration without requiring runtime secrets locally', () => {
    expect(() => validateProductionConfig('// comment\n' + config())).not.toThrow();
  });
  it('stops placeholder database IDs and origins before migrations or deployment', () => {
    expect(() => validateProductionConfig(config({ d1_databases: [{ binding: 'DB', database_name: 'ansask-prod',
      database_id: '00000000-0000-4000-8000-000000000002' }] }))).toThrow('Database ID');
    expect(() => validateProductionConfig(config({ vars: { APP_ORIGIN: 'https://ansask.example.com' } }))).toThrow('APP_ORIGIN');
  });
  it('requires workers.dev to stay enabled when it is the app origin', () => {
    expect(() => validateProductionConfig(config({ workers_dev: false }))).toThrow('workers_dev');
  });
});
