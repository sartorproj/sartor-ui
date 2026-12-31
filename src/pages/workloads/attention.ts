import type { AttentionItem, AttentionSource } from '@/areas/types';
import { formatCount } from '@/lib/format';
import { workloadPath } from '@/lib/paths';
import { inClusters } from '@/lib/server';
import { workloadState, type WorkloadStateId } from '@/lib/workloadState';
import { apiV2 } from '@/lib/v2/api';
import type { Schemas } from '@/lib/v2/client';
import { listed } from '@/lib/words';

/** More workloads than this with the same problem are one line, or they would hide the rest. */
const SINGLE = 2;

const KINDS: Array<{ id: WorkloadStateId; tone: AttentionItem['tone']; one: (name: string) => string; many: (count: string) => string }> = [
  { id: 'memory', tone: 'bad', one: (name) => `${name} runs out of memory`, many: (count) => `${count} workloads run out of memory` },
  { id: 'failing', tone: 'warn', one: (name) => `${name} can't be analyzed`, many: (count) => `${count} workloads can't be analyzed` },
  { id: 'notReady', tone: 'warn', one: (name) => `${name} isn't ready`, many: (count) => `${count} workloads aren't ready` },
];

/** The same workload in several clusters is one thing to look at. */
function sameWorkload(workloads: Schemas['Workload'][]): Schemas['Workload'][][] {
  const found = new Map<string, Schemas['Workload'][]>();
  for (const w of workloads) {
    const key = [w.namespace, w.group, w.kind, w.name, w.component].join('\0');
    const known = found.get(key);
    if (known) known.push(w);
    else found.set(key, [w]);
  }
  return [...found.values()];
}

export function workloadItems(workloads: Schemas['Workload'][]): AttentionItem[] {
  const states = workloads.map((w) => ({ w, state: workloadState(w) }));
  return KINDS.flatMap(({ id, tone, one, many }): AttentionItem[] => {
    const found = sameWorkload(states.filter(({ state }) => state.id === id).map(({ w }) => w));
    if (found.length > SINGLE) {
      return [{ id, tone, title: many(formatCount(found.length)), text: `${listed(found.map(([w]) => w.name))}.`, action: { label: 'See them', to: `/workloads?state=${id}` } }];
    }
    return found.map((places) => {
      const [w] = places;
      const single = places.length === 1;
      return {
        id: `${id}/${w.namespace}/${w.kind}/${w.name}/${w.component ?? ''}`,
        tone,
        title: one(w.name),
        text: `${listed(places.map((p) => p.cluster))}, ${w.namespace}. ${single ? (workloadState(w).why ?? '') : `In ${formatCount(places.length)} clusters.`}`.trim(),
        action: single ? { label: 'Open the workload', to: workloadPath(w) } : { label: 'See them', to: `/workloads?${new URLSearchParams({ state: id, search: w.name })}` },
      };
    });
  });
}

export const workloadAttention: AttentionSource = {
  id: 'workloads',
  what: 'the workloads',
  load: async (selected) => {
    const { items } = await apiV2.listWorkloads(selected.length > 0 ? { clusters: selected } : {});
    return workloadItems(items.filter((w) => inClusters(selected, w.cluster)));
  },
};
