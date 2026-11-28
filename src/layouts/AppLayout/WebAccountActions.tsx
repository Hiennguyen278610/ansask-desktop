import { useContext } from 'react';
import { Link } from '@tanstack/react-router';
import { CircleUserRound, Shield } from 'lucide-react';
import { WebAccount } from '@/shared/api/web-account';
import { Button } from '@/shared/components/ui/button';
import { cn } from '@/shared/lib/cn';

export function WebAccountActions({
  compact = false,
  showAdmin = true,
  onOpenAccount,
}: {
  compact?: boolean;
  showAdmin?: boolean;
  onOpenAccount?: () => void;
}) {
  const account = useContext(WebAccount);
  if (!account) return null;

  return (
    <div className="grid gap-1">
      {onOpenAccount ? (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={onOpenAccount}
          aria-label={`Tài khoản ${account.username}`}
          title={compact ? account.username : 'Tài khoản'}
          className={cn('w-full', compact ? 'justify-center px-2' : 'justify-start px-3')}
        >
          <CircleUserRound size={16} className="shrink-0" />
          {!compact && <span className="truncate">{account.username}</span>}
        </Button>
      ) : (
        <Button asChild size="sm" variant="ghost" className={cn('w-full', compact ? 'justify-center px-2' : 'justify-start px-3')}>
          <Link to="/settings" aria-label={`Tài khoản ${account.username}`} title="Tài khoản">
            <CircleUserRound size={16} className="shrink-0" />
            {!compact && <span className="truncate">{account.username}</span>}
          </Link>
        </Button>
      )}
      {showAdmin && account.admin && (
        <Button asChild size="sm" variant="ghost" className={cn('w-full', compact ? 'justify-center px-2' : 'justify-start px-3')}>
          <Link to="/admin" aria-label="Quản trị" title="Quản trị">
            <Shield size={16} className="shrink-0" />
            {!compact && 'Quản trị'}
          </Link>
        </Button>
      )}
    </div>
  );
}
