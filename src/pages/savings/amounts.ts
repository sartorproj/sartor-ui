import type { VerifiedSavingsReport } from '@/lib/api';
import { formatCompactAmount } from '@/lib/format';
import { formatMoney } from '@/lib/pricing';
import type { Schemas } from '@/lib/v2/client';

export interface SavingText {
  /** Without a sign; `less` says what it means. */
  value: string;
  unit: string;
  less: boolean;
}

/** In money where there are prices, or else in cores and GiB. */
function savingText(cores: number, gib: number, perMonth: number | undefined, currency: string | undefined): SavingText {
  const less = (perMonth ?? cores) >= 0;
  if (perMonth !== undefined) return { value: formatMoney(Math.abs(perMonth), currency), unit: 'a month', less };
  return { value: `${formatCompactAmount(Math.abs(cores))} cores`, unit: `and ${formatCompactAmount(less ? gib : -gib)} GiB`, less };
}

/** What all open recommendations together would save. */
export const possibleSaving = ({ totals, pricing }: Schemas['Savings']) => savingText(totals.cpu.netCores, totals.memory.netGiB, totals.cost?.netPerMonth, pricing?.currency);

/** What merged changes saved and still save. */
export const verifiedSaving = ({ totals, pricing }: VerifiedSavingsReport) => savingText(totals.cpuCores, totals.memoryGiB, totals.costPerMonth, pricing?.currency);
