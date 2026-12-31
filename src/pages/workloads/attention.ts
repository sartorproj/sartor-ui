import type { AttentionItem } from '@/areas/types';
import { changeRequestLabel } from '@/lib/fleet';
import { workloadPath } from '@/lib/paths';
import { pullRequestWarning, workloadRef } from '@/lib/v2/adapters';
import { apiV2 } from '@/lib/v2/api';

/** Open pull requests with values that may be too low: somebody could merge them. */
export async function pullRequestsToCheck(clusters: string[]): Promise<AttentionItem[]> {
  const { items } = await apiV2.listWorkloads({ clusters });
  return items.flatMap((w): AttentionItem[] => {
    const warning = pullRequestWarning(w);
    if (!warning) return [];
    const { provider = '', number } = w.pullRequest!;
    const target = workloadRef(w);
    const path = workloadPath(target);
    return [
      {
        id: `pull-request-${path}`,
        title: `${w.name}${w.component ? `/${w.component}` : ''} has an open pull request to check${number === undefined ? '' : `, ${changeRequestLabel({ provider, number })}`}`,
        text: `${w.cluster}, ${w.namespace}. ${warning}`,
        tone: 'warn',
        action: { label: 'Open the workload', to: path },
      },
    ];
  });
}
