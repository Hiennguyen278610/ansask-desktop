import { describe, expect, it } from 'vitest';
import { allWebPermissionBits, allowsWebPermission, webPermissionBit, webPermissionGroups } from '../../src/domain/web-permissions';

const actions = webPermissionGroups.flatMap(({ actions }) => actions.map(([action]) => action));

describe('web permissions', () => {
  it('always grants admins every action and gives ordinary users no management actions by default', () => {
    expect(actions.every((action) => allowsWebPermission('admin', 0, action))).toBe(true);
    expect(actions.some((action) => allowsWebPermission('user', 0, action))).toBe(false);
  });

  it('keeps permission bits distinct and separates destructive actions from view and restore', () => {
    expect(new Set(actions.map(webPermissionBit)).size).toBe(actions.length);
    expect(actions.reduce((mask, action) => mask | webPermissionBit(action), 0)).toBe(allWebPermissionBits);
    const mask = webPermissionBit('exam.create') | webPermissionBit('trash.restore');
    expect(allowsWebPermission('user', mask, 'exam.create')).toBe(true);
    expect(allowsWebPermission('user', mask, 'exam.edit')).toBe(false);
    expect(allowsWebPermission('user', mask, 'trash.view')).toBe(true);
    expect(allowsWebPermission('user', mask, 'trash.purge')).toBe(false);
    expect(allowsWebPermission('user', webPermissionBit('exam.edit'), 'exam.answers')).toBe(true);
  });
});
