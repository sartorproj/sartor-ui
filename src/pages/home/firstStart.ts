import { keepsPolicies, mayWritePolicies } from '@/lib/access';
import type { ServerState } from '@/lib/server';
import type { Schemas } from '@/lib/v2/client';

/** What a new installation has to get next. */
export type Missing = 'workloads' | 'data' | 'policy';

/**
 * Undefined when nothing is missing, and when that isn't known: an installation that works must never look new
 * because a request failed. A policy is only missing for those who could write one for the whole installation.
 */
export function missingAtStart(info: ServerState['info'], counts: Schemas['SavingsCounts'] | undefined, policies: number | undefined): Missing | undefined {
  if (!counts) return undefined;
  if (counts.total === 0) return 'workloads';
  if (counts.total === counts.skippedNoAnalysis) return 'data';
  const mayAddPolicy = keepsPolicies(info) && mayWritePolicies(info) && !info?.caller.clusters;
  return policies === 0 && mayAddPolicy ? 'policy' : undefined;
}
