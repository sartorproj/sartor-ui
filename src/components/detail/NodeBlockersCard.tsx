import { useQuery } from '@tanstack/react-query';
import { mayReadNodes, nodeBlockersMissing } from '@/lib/access';
import { clusterNotes } from '@/lib/consolidation';
import { formatCount } from '@/lib/format';
import type { WorkloadRef } from '@/lib/paths';
import { useServer } from '@/lib/server';
import { isMissing, isUnavailable } from '@/lib/v2/client';
import { consolidationQuery, workloadBlockersQuery } from '@/lib/v2/queries';
import { BlockerFix, BlockerHolds, BlockerSaving, BlockerWhat } from '../nodes/BlockerParts';
import { InlineNote, Section } from './primitives';
import { errorMessage } from './usageQueries';

/** What keeps nodes from being removed because of this workload. Without a blocker there is nothing to show. */
export function NodeBlockersCard({ workload }: { workload: WorkloadRef }) {
  const { info } = useServer();
  const allowed = !!info && nodeBlockersMissing(info) === undefined && mayReadNodes(info);
  const { data, error } = useQuery({ ...workloadBlockersQuery(workload), enabled: allowed });
  const items = data?.items ?? [];
  const { data: clusters, dataUpdatedAt } = useQuery({ ...consolidationQuery([workload.cluster]), enabled: allowed && items.length > 0 });
  if (!allowed) return null;
  if (!data) return !error || isUnavailable(error) || isMissing(error) ? null : <InlineNote>Could not load what keeps the nodes of this workload: {errorMessage(error)}</InlineNote>;
  if (items.length === 0) return null;
  const old = clusterNotes(clusters?.items ?? [], dataUpdatedAt).find((n) => n.reportAge);
  return (
    <Section id="node-blockers" title="Keeps nodes from being removed" description="Fixing this can remove whole nodes. The amounts aren’t part of the savings of this workload.">
      {old && (
        <InlineNote className="mb-4">
          This is from {old.reportAge}. {old.texts[0]}
        </InlineNote>
      )}
      <ul className="divide-y divide-border text-[13px]">
        {items.map((b) => (
          <li key={b.id} className="grid gap-x-6 gap-y-3 py-4 first:pt-0 last:pb-0 lg:grid-cols-[minmax(0,2fr)_5rem_minmax(0,1.6fr)_minmax(0,1.2fr)]">
            <BlockerWhat blocker={b} />
            <BlockerHolds blocker={b} />
            <BlockerFix fix={b.fix} effect={b.effect} />
            <BlockerSaving blocker={b} />
          </li>
        ))}
      </ul>
      {data.total > items.length && <p className="mt-3 text-xs text-subtle">And {formatCount(data.total - items.length)} more.</p>}
    </Section>
  );
}
