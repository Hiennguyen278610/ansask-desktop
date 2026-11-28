import { useContext, useEffect, useState, type SubmitEvent } from 'react';
import * as Tabs from '@radix-ui/react-tabs';
import { Check, Copy, Eye, EyeOff, KeyRound, Pencil, RefreshCw, ShieldOff } from 'lucide-react';
import { toast } from 'sonner';
import { WebAccount } from '@/shared/api/web-account';
import { Button } from '@/shared/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui/dialog';
import { Input } from '@/shared/components/ui/input';
import { Switch } from '@/shared/components/ui/switch';
import { authRequest, errorMessage, type Role, type User } from './auth-api';

const fieldClass = 'h-9 w-full rounded-[var(--radius-md)] border bg-[var(--surface)] px-3 text-sm';
const tabClass = 'rounded-md border px-3 py-2 text-sm data-[state=active]:bg-[var(--primary-soft)] data-[state=active]:text-[var(--primary-text)]';

const PASSWORD_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*-_';

function generateTempPassword(length = 18): string {
  const bytes = new Uint8Array(length * 2);
  crypto.getRandomValues(bytes);
  const chars: string[] = [];
  const limit = Math.floor(256 / PASSWORD_ALPHABET.length) * PASSWORD_ALPHABET.length;
  let i = 0;
  while (chars.length < length) {
    if (i >= bytes.length) {
      crypto.getRandomValues(bytes);
      i = 0;
    }
    const value = bytes[i++];
    if (value < limit) chars.push(PASSWORD_ALPHABET[value % PASSWORD_ALPHABET.length]);
  }
  return chars.join('');
}

async function copySecret(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function EditUserDialog({
  user,
  onOpenChange,
  busy,
  onSave,
}: {
  user: User | null;
  onOpenChange: (open: boolean) => void;
  busy: boolean;
  onSave: (id: string, payload: { username: string; role: Role; active: boolean; email: string | null }) => Promise<boolean>;
}) {
  const [username, setUsername] = useState(user?.username ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [role, setRole] = useState<Role>(user?.role ?? 'user');
  const [active, setActive] = useState(user ? user.active === 1 : true);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) return;
    const ok = await onSave(user.id, {
      username: username.trim().toLowerCase(),
      role,
      active,
      email: email.trim() || null,
    });
    if (ok) onOpenChange(false);
  }

  return (
    <Dialog open={user !== null} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Sửa tài khoản</DialogTitle>
          <DialogDescription>
            Cập nhật tên đăng nhập, email khôi phục, vai trò hoặc trạng thái hoạt động cho{' '}
            <strong className="text-[var(--text)]">@{user?.username}</strong>.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={(e) => { void submit(e); }} className="mt-4 space-y-4">
          <div className="grid gap-1.5">
            <label htmlFor="edit-user-username" className="text-sm font-medium text-[var(--text)]">
              Tên đăng nhập
            </label>
            <Input
              id="edit-user-username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              minLength={3}
              maxLength={48}
              pattern="[A-Za-z0-9_.\-]{3,48}"
              autoComplete="off"
              disabled={busy}
            />
            <p className="text-xs text-[var(--text-subtle)]">3–48 ký tự gồm chữ thường, số, dấu chấm, gạch ngang hoặc gạch dưới.</p>
          </div>

          <div className="grid gap-1.5">
            <label htmlFor="edit-user-email" className="text-sm font-medium text-[var(--text)]">
              Email khôi phục (tùy chọn)
            </label>
            <Input
              id="edit-user-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              maxLength={254}
              placeholder="Để trống nếu chưa có"
              autoComplete="off"
              disabled={busy}
            />
          </div>

          <div className="grid gap-1.5">
            <label htmlFor="edit-user-role" className="text-sm font-medium text-[var(--text)]">
              Vai trò
            </label>
            <select
              id="edit-user-role"
              className={fieldClass}
              value={role}
              onChange={(e) => setRole(e.target.value as Role)}
              disabled={busy}
            >
              <option value="user">Người dùng</option>
              <option value="admin">Quản trị</option>
            </select>
          </div>

          <div className="flex items-center justify-between gap-4 rounded-[var(--radius-md)] border p-3">
            <div className="space-y-0.5">
              <label htmlFor="edit-user-active" className="text-sm font-medium text-[var(--text)] cursor-pointer">
                Tài khoản đang hoạt động
              </label>
              <p className="text-xs text-[var(--text-muted)]">
                Tắt mục này sẽ khóa đăng nhập và thu hồi ngay các phiên đang mở.
              </p>
            </div>
            <Switch id="edit-user-active" checked={active} onCheckedChange={setActive} disabled={busy} />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>
              Hủy
            </Button>
            <Button type="submit" disabled={busy}>
              Lưu thay đổi
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ResetPasswordDialog({
  user,
  onOpenChange,
  busy,
  onReset,
}: {
  user: User | null;
  onOpenChange: (open: boolean) => void;
  busy: boolean;
  onReset: (id: string, payload: { password: string; mustChangePassword: boolean }) => Promise<boolean>;
}) {
  const [password, setPassword] = useState(() => generateTempPassword());
  const [showPassword, setShowPassword] = useState(true);
  const [mustChangePassword, setMustChangePassword] = useState(true);
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    if (!password) return;
    const ok = await copySecret(password);
    if (ok) {
      setCopied(true);
      toast.success('Đã sao chép mật khẩu tạm');
      window.setTimeout(() => setCopied(false), 1800);
    } else {
      toast.error('Không thể tự sao chép, hãy bôi đen mật khẩu để copy thủ công.');
    }
  }

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) return;
    const ok = await onReset(user.id, { password, mustChangePassword });
    if (ok) onOpenChange(false);
  }

  return (
    <Dialog open={user !== null} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Đặt lại mật khẩu</DialogTitle>
          <DialogDescription>
            Cấp mật khẩu tạm mới cho <strong className="text-[var(--text)]">@{user?.username}</strong>. Toàn bộ phiên đang đăng nhập và mã OTP cũ của tài khoản này sẽ bị thu hồi ngay.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={(e) => { void submit(e); }} className="mt-4 space-y-4">
          <div className="grid gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="reset-user-password" className="text-sm font-medium text-[var(--text)]">
                Mật khẩu tạm mới
              </label>
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2 text-xs"
                  disabled={busy}
                  onClick={() => {
                    setPassword(generateTempPassword());
                    setShowPassword(true);
                    setCopied(false);
                  }}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Tạo mới
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2 text-xs"
                  disabled={busy || !password}
                  onClick={() => void handleCopy()}
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-[var(--success-text)]" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? 'Đã chép' : 'Sao chép'}
                </Button>
              </div>
            </div>

            <div className="relative">
              <Input
                id="reset-user-password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={15}
                maxLength={128}
                autoComplete="new-password"
                className="pr-10 font-mono text-sm"
                disabled={busy}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="absolute top-0 right-0"
                aria-label={showPassword ? 'Ẩn mật khẩu tạm' : 'Hiện mật khẩu tạm'}
                onClick={() => setShowPassword((v) => !v)}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </Button>
            </div>
            <p className="text-xs text-[var(--text-subtle)]">Dài 15–128 ký tự. Hãy sao chép trước khi lưu để gửi cho thành viên.</p>
          </div>

          <div className="flex items-center justify-between gap-4 rounded-[var(--radius-md)] border p-3">
            <div className="space-y-0.5">
              <label htmlFor="reset-must-change" className="text-sm font-medium text-[var(--text)] cursor-pointer">
                Yêu cầu đổi mật khẩu khi đăng nhập lại
              </label>
              <p className="text-xs text-[var(--text-muted)]">
                Thành viên sẽ phải tự đặt mật khẩu riêng ngay sau khi đăng nhập bằng mật khẩu tạm.
              </p>
            </div>
            <Switch
              id="reset-must-change"
              checked={mustChangePassword}
              onCheckedChange={setMustChangePassword}
              disabled={busy}
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>
              Hủy
            </Button>
            <Button type="submit" disabled={busy}>
              <KeyRound className="h-4 w-4" />
              Đặt lại mật khẩu
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function AdminUsers({ onAuthChange }: { onAuthChange: () => Promise<void> }) {
  const account = useContext(WebAccount);
  const [users, setUsers] = useState<User[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [editTarget, setEditTarget] = useState<User | null>(null);
  const [resetTarget, setResetTarget] = useState<User | null>(null);

  // Create form state
  const [newPasswordValue, setNewPasswordValue] = useState('');
  const [showCreatePassword, setShowCreatePassword] = useState(false);
  const [createMustChange, setCreateMustChange] = useState(true);
  const [copiedCreate, setCopiedCreate] = useState(false);

  useEffect(() => {
    let current = true;
    authRequest<User[]>('/admin/users').then((list) => {
      if (current) setUsers(list);
    }).catch((failure: unknown) => {
      if (current) setError(errorMessage(failure));
    });
    return () => { current = false; };
  }, []);

  async function run(path: string, method: string, data?: unknown, successMessage = 'Đã lưu thay đổi.') {
    setBusy(true);
    setError('');
    setStatus('');
    try {
      await authRequest(path, method, data);
      await onAuthChange();
      setUsers(await authRequest<User[]>('/admin/users'));
      setStatus(successMessage);
      toast.success(successMessage);
      return true;
    } catch (failure) {
      const msg = errorMessage(failure);
      setError(msg);
      toast.error(msg);
      await onAuthChange().catch(() => undefined);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function create(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const rawEmail = String(data.get('email') ?? '').trim();
    if (await run('/admin/users', 'POST', {
      username: data.get('username'),
      password: newPasswordValue,
      role: data.get('role') as Role,
      email: rawEmail || undefined,
      mustChangePassword: createMustChange,
    }, 'Đã tạo tài khoản mới.')) {
      form.reset();
      setNewPasswordValue('');
      setCreateMustChange(true);
      setCopiedCreate(false);
    }
  }

  async function handleCopyCreatePassword() {
    if (!newPasswordValue) return;
    if (await copySecret(newPasswordValue)) {
      setCopiedCreate(true);
      toast.success('Đã sao chép mật khẩu');
      window.setTimeout(() => setCopiedCreate(false), 1800);
    } else {
      toast.error('Không thể tự sao chép, hãy copy thủ công.');
    }
  }

  return (
    <section className="mt-8 rounded-[var(--radius-lg)] border bg-[var(--surface)] p-5 sm:p-7">
      <h2 className="text-xl font-bold">Quản lý tài khoản</h2>
      {error && <p role="alert" className="my-3 text-sm font-medium text-[var(--destroy-text)]">{error}</p>}
      {status && <p role="status" className="my-3 text-sm font-medium text-[var(--success-text)]">{status}</p>}
      <Tabs.Root defaultValue="accounts" className="mt-4">
        <Tabs.List aria-label="Quản lý tài khoản" className="flex flex-wrap gap-2">
          <Tabs.Trigger value="accounts" className={tabClass}>Danh sách tài khoản ({users.length})</Tabs.Trigger>
          <Tabs.Trigger value="create" className={tabClass}>Tạo tài khoản</Tabs.Trigger>
        </Tabs.List>

        <Tabs.Content value="create">
          <form onSubmit={(e) => { void create(e); }} className="my-5 grid gap-4 sm:grid-cols-2">
            <label className="grid gap-1.5 text-sm font-medium">
              Tên đăng nhập mới
              <Input name="username" required minLength={3} maxLength={48} autoComplete="off" placeholder="vd: minhanh" />
            </label>

            <div className="grid gap-1.5 text-sm font-medium">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="create-user-password">Mật khẩu ban đầu</label>
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-6 px-2 text-xs"
                    disabled={busy}
                    onClick={() => {
                      setNewPasswordValue(generateTempPassword());
                      setShowCreatePassword(true);
                      setCopiedCreate(false);
                    }}
                  >
                    <RefreshCw className="h-3 w-3" />
                    Tạo ngẫu nhiên
                  </Button>
                  {newPasswordValue && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-6 px-2 text-xs"
                      disabled={busy}
                      onClick={() => void handleCopyCreatePassword()}
                    >
                      {copiedCreate ? <Check className="h-3 w-3 text-[var(--success-text)]" /> : <Copy className="h-3 w-3" />}
                      {copiedCreate ? 'Đã chép' : 'Copy'}
                    </Button>
                  )}
                </div>
              </div>
              <div className="relative">
                <Input
                  id="create-user-password"
                  type={showCreatePassword ? 'text' : 'password'}
                  name="password"
                  value={newPasswordValue}
                  onChange={(e) => setNewPasswordValue(e.target.value)}
                  required
                  minLength={15}
                  maxLength={128}
                  autoComplete="new-password"
                  placeholder="Tối thiểu 15 ký tự"
                  className="pr-10"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="absolute top-0 right-0"
                  aria-label={showCreatePassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  onClick={() => setShowCreatePassword((v) => !v)}
                >
                  {showCreatePassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </Button>
              </div>
            </div>

            <label className="grid gap-1.5 text-sm font-medium">
              Email khôi phục (tùy chọn)
              <Input type="email" name="email" maxLength={254} autoComplete="off" placeholder="Không bắt buộc" />
            </label>

            <label className="grid gap-1.5 text-sm font-medium">
              Vai trò ban đầu
              <select className={fieldClass} name="role" defaultValue="user">
                <option value="user">Người dùng</option>
                <option value="admin">Quản trị</option>
              </select>
            </label>

            <div className="flex items-center justify-between gap-4 rounded-[var(--radius-md)] border p-3 sm:col-span-2">
              <div className="space-y-0.5">
                <label htmlFor="create-must-change" className="text-sm font-medium text-[var(--text)] cursor-pointer">
                  Yêu cầu đổi mật khẩu ở lần đăng nhập đầu tiên
                </label>
                <p className="text-xs text-[var(--text-muted)]">
                  Thành viên sẽ tự đặt mật khẩu riêng ngay khi đăng nhập lần đầu.
                </p>
              </div>
              <Switch
                id="create-must-change"
                checked={createMustChange}
                onCheckedChange={setCreateMustChange}
                disabled={busy}
              />
            </div>

            <Button type="submit" className="sm:w-fit" disabled={busy}>Tạo tài khoản</Button>
          </form>
        </Tabs.Content>

        <Tabs.Content value="accounts" className="mt-4">
          <p className="mb-4 text-sm text-[var(--text-muted)]">
            Mỗi tài khoản sở hữu thư viện môn học và bộ đề riêng, và có thể tự chia sẻ trực tiếp cho tài khoản khác. Quản trị viên có thể sửa thông tin, đặt lại mật khẩu tạm hoặc thu hồi phiên đăng nhập.
          </p>

          <div className="divide-y rounded-lg border">
            {users.map((user) => {
              const isSelf = account?.username === user.username;
              return (
                <div
                  key={user.id}
                  className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong className="break-all text-sm font-semibold text-[var(--text)]">
                        @{user.username}
                      </strong>
                      {isSelf && (
                        <span className="rounded-full bg-[var(--surface-muted)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text-muted)]">
                          Bạn
                        </span>
                      )}
                      <span
                        className={
                          user.role === 'admin'
                            ? 'rounded-full bg-[var(--primary-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--primary-text)]'
                            : 'rounded-full bg-[var(--surface-muted)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text-muted)]'
                        }
                      >
                        {user.role === 'admin' ? 'Quản trị' : 'Người dùng'}
                      </span>
                      <span
                        className={
                          user.active === 1
                            ? 'rounded-full bg-[var(--success-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--success-text)]'
                            : 'rounded-full bg-[var(--destroy-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--destroy-text)]'
                        }
                      >
                        {user.active === 1 ? 'Hoạt động' : 'Đã khóa'}
                      </span>
                      {user.mustChangePassword === 1 && (
                        <span className="rounded-full bg-[var(--warning-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--warning-text)]">
                          Chờ đổi mật khẩu
                        </span>
                      )}
                    </div>
                    <p className="truncate text-xs text-[var(--text-muted)]">
                      Email khôi phục: {user.email ?? 'Chưa gán'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => setEditTarget(user)}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Sửa
                    </Button>
                    {!isSelf && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => setResetTarget(user)}
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                        Đặt lại MK
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => void run(`/admin/users/${user.id}/revoke`, 'POST', undefined, `Đã thu hồi các phiên của @${user.username}.`)}
                    >
                      <ShieldOff className="h-3.5 w-3.5" />
                      Thu hồi phiên
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </Tabs.Content>
      </Tabs.Root>

      <EditUserDialog
        key={editTarget ? `edit-${editTarget.id}-${editTarget.username}-${editTarget.role}-${editTarget.active}-${editTarget.email ?? ''}` : 'edit-closed'}
        user={editTarget}
        busy={busy}
        onOpenChange={(open) => { if (!open) setEditTarget(null); }}
        onSave={(id, payload) => run(`/admin/users/${id}`, 'PATCH', payload, 'Đã cập nhật thông tin tài khoản.')}
      />

      <ResetPasswordDialog
        key={resetTarget ? `reset-${resetTarget.id}` : 'reset-closed'}
        user={resetTarget}
        busy={busy}
        onOpenChange={(open) => { if (!open) setResetTarget(null); }}
        onReset={(id, payload) => run(
          `/admin/users/${id}/reset-password`,
          'POST',
          payload,
          payload.mustChangePassword
            ? `Đã đặt lại mật khẩu tạm cho @${resetTarget?.username ?? ''} (yêu cầu đổi khi đăng nhập lại).`
            : `Đã đặt lại mật khẩu cho @${resetTarget?.username ?? ''}.`,
        )}
      />
    </section>
  );
}
