export const webPermissionGroups = [
  { label: 'Môn học', actions: [['subject.create', 'Tạo'], ['subject.edit', 'Sửa'], ['subject.delete', 'Xóa']] },
  { label: 'Bộ đề', actions: [['exam.create', 'Tạo / nhập'], ['exam.edit', 'Sửa'], ['exam.delete', 'Xóa'], ['exam.answers', 'Xem / xuất đáp án']] },
  { label: 'Thùng rác', actions: [['trash.view', 'Xem'], ['trash.restore', 'Khôi phục'], ['trash.purge', 'Xóa vĩnh viễn']] },
] as const;

export type WebPermission = typeof webPermissionGroups[number]['actions'][number][0];
// The database stores these bit positions. Append new actions without reordering existing ones.
const keys = webPermissionGroups.flatMap(({ actions }) => actions.map(([key]) => key));

export function webPermissionBit(permission: WebPermission) {
  return 1 << keys.indexOf(permission);
}

export function allowsWebPermission(role: 'admin' | 'user', mask: number, permission: WebPermission) {
  if (role === 'admin' || (mask & webPermissionBit(permission)) !== 0) return true;
  if (permission === 'trash.view') return (mask & (webPermissionBit('trash.restore') | webPermissionBit('trash.purge'))) !== 0;
  if (permission === 'exam.answers') return (mask & webPermissionBit('exam.edit')) !== 0;
  return false;
}

export const allWebPermissionBits = (1 << keys.length) - 1;
