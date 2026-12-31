import type { SavingsAmounts } from '@/lib/api';
import { formatSignedCompactAmount } from '@/lib/format';
import { formatMoney } from '@/lib/pricing';

/** What the totals would be with fixed scaling targets, in place of the ones above it. */
export function ConvertedTotals({ totals, currency }: { totals?: SavingsAmounts; currency?: string }) {
  if (!totals) return null;
  const { cpu, memory, cost } = totals;
  const value = 'font-mono tabular-nums text-foreground';
  return (
    <p className="shrink-0 border-b border-border px-5 py-2 text-xs text-muted-foreground">
      With every convertible scaling target of these workloads converted, the net change would be{' '}
      <span className={value}>{formatSignedCompactAmount(-cpu.netCores)} cores</span> and <span className={value}>{formatSignedCompactAmount(-memory.netGiB)} GiB</span>
      {cost && (
        <>
          , net savings of <span className={value}>{formatMoney(cost.netPerMonth, currency)}</span> a month
        </>
      )}
      . This replaces the numbers above and isn’t added to them.
    </p>
  );
}
