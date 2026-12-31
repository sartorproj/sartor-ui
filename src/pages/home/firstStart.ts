import type { Schemas } from '@/lib/v2/client';

/** What a new installation has to get next. */
export type Missing = 'workloads' | 'data';

/**
 * Until a policy or a Tailoring follows workloads and one of them is analyzed. Undefined also when that isn't
 * known: an installation that works must never look new because a request failed.
 */
export function missingAtStart(counts: Schemas['SavingsCounts'] | undefined): Missing | undefined {
  if (!counts) return undefined;
  if (counts.total === 0) return 'workloads';
  return counts.total === counts.skippedNoAnalysis ? 'data' : undefined;
}
