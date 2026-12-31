import { GitPullRequest } from 'lucide-react';
import type { Area, AttentionItem } from '@/areas/types';
import { isApprover, keepsApprovals } from '@/lib/approval';
import type { ServerState } from '@/lib/server';
import { apiV2 } from '@/lib/v2/api';

const decides = ({ info, signIn }: ServerState) => keepsApprovals(info, signIn) && isApprover(info);

/** The changes that this person can decide about, not those that only others can. */
const waitingForMe = async (clusters: string[]) => {
  const { items } = await apiV2.listAllChanges({ clusters: clusters.length > 0 ? clusters : undefined, approval: ['pending'] });
  return items.filter((c) => c.approval?.mayDecide?.approve || c.approval?.mayDecide?.reject);
};

export const changes: Area = {
  id: 'changes',
  nav: {
    group: 'troubleshoot',
    label: 'Changes',
    icon: GitPullRequest,
    to: '/changes',
    words: ['pull requests', 'merge requests', 'history', 'approvals'],
    count: { what: 'waiting for your approval', shown: decides, load: async (clusters) => (await waitingForMe(clusters)).length },
  },
  routes: {
    '/changes': () => import('./Changes'),
    '/changes/:change': () => import('./ChangeDetail'),
  },
  attention: [
    {
      id: 'approvals-waiting',
      what: 'the approvals',
      shown: decides,
      load: async (clusters) =>
        (await waitingForMe(clusters)).map(
          (c): AttentionItem => ({
            id: `approval-${c.id}`,
            title: `${c.workload.name} waits for an approval`,
            text: `${c.workload.cluster}, ${c.workload.namespace}.`,
            tone: 'warn',
            since: c.approval?.requestedAt ? Date.parse(c.approval.requestedAt) : undefined,
            action: { label: 'Review', to: `/changes/${encodeURIComponent(c.id)}` },
          }),
        ),
    },
  ],
};
