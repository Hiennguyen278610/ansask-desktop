import { useContext } from 'react';
import { Link, useSearch } from '@tanstack/react-router';
import { KeyRound, Shield, UsersRound } from 'lucide-react';
import { WebAccount } from '@/shared/api/web-account';
import { Button } from '@/shared/components/ui/button';
import { AdminActivity } from './AdminActivity';
import { AdminUsers } from './AdminUsers';

const modules = [
  { id: 'users', label: 'Tài khoản', Icon: UsersRound },
  { id: 'sessions', label: 'Phiên đăng nhập', Icon: Shield },
  { id: 'recovery', label: 'Khôi phục mật khẩu', Icon: KeyRound },
] as const;

export function AdminWorkspace() {
  const account = useContext(WebAccount);
  const { module: requested } = useSearch({ from: '/_app/admin' });
  if (!account?.admin) return <p role="alert">Bạn cần quyền quản trị.</p>;
  const onAuthChange = account.refresh;
  const module = modules.find(({ id }) => id === requested)?.id ?? 'users';

  return (
    <>
      <nav aria-label="Module quản trị" className="mt-7 flex flex-wrap gap-2 border-b pb-3">
        {modules.map(({ id, label, Icon }) => (
          <Button asChild key={id} variant={module === id ? 'secondary' : 'ghost'}>
            <Link to="/admin" search={{ module: id }} aria-current={module === id ? 'page' : undefined}>
              <Icon size={17} aria-hidden="true" />{label}
            </Link>
          </Button>
        ))}
      </nav>
      {module === 'users' && <AdminUsers onAuthChange={onAuthChange} />}
      {(module === 'sessions' || module === 'recovery') && <AdminActivity key={module} module={module} onAuthChange={onAuthChange} />}
    </>
  );
}
