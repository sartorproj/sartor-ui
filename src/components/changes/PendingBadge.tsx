import { formatCount } from '@/lib/format';
import { usePendingApprovals } from '@/lib/usePendingApprovals';

export function PendingBadge() {
  const count = usePendingApprovals();
  if (count === 0) return null;
  return (
    <span className="absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-warn px-1 text-[9px] font-semibold leading-none text-background">
      <span aria-hidden>{count > 99 ? '99+' : count}</span>
      <span className="sr-only">{formatCount(count)} waiting for an approval</span>
    </span>
  );
}
