import { useState } from 'react';
import { Link } from 'react-router';
import { Scroller } from '@/components/Scroller';
import type { WorkloadScan } from '@/lib/api';
import { clusterLabel, type QueryView } from '@/lib/analytics';
import { FLEET_RESOURCE_LABELS, serializeFleetView, topMovers, type FleetResourceName, type FleetViewState } from '@/lib/fleet';
import { changeTone, formatAmount, formatChangePercent, formatSignedAmount, TONE_TEXT } from '@/lib/format';
import { formatMoney } from '@/lib/pricing';
import { replicasOrTime } from '@/lib/runningTime';
import { useServer } from '@/lib/server';
import { cn } from '@/lib/utils';
import { ErrorNote } from '../AnalyticsNotes';
import { Section, Segmented } from '../detail/primitives';
import { Skeleton } from '../ops';
import { RunningTimeNote } from '../RunningTimeNote';
import { TailoringLink } from '../TailoringLink';

const RESOURCE_OPTIONS = [
  { value: 'cpu', label: 'CPU' },
  { value: 'memory', label: 'Memory' },
] as const;

export interface TopMoversProps {
  scan: QueryView<WorkloadScan>;
  view: FleetViewState;
}

/** The Tailorings whose recommendation would move the totals the most. */
export function TopMovers({ scan, view }: TopMoversProps) {
  const [resource, setResource] = useState<FleetResourceName>('cpu');
  const movers = scan.data ? topMovers(scan.data.rows, view, resource) : [];
  const showCost = movers.some((m) => m.row.cost);
  const { showClusters } = useServer();
  const showCluster = showClusters && movers.some((m) => m.row.cluster);
  const unit = resource === 'cpu' ? 'cores' : 'GiB';
  const filters = serializeFleetView({ window: '168h', clusters: view.clusters, namespaces: view.namespaces }).toString();
  const th = 'h-8 whitespace-nowrap px-3 font-semibold';
  const num = 'px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap';

  return (
    <Section
      id="movers"
      title="Top movers"
      description={`Open recommendations that would change requested ${resource === 'cpu' ? 'CPU' : 'memory'} the most, over all replicas.`}
      actions={
        <>
          <Link to={{ pathname: '/analytics', search: filters }} className="text-[12px] text-primary hover:underline">
            All workloads in Analytics
          </Link>
          <Segmented label="Rank by" options={RESOURCE_OPTIONS} value={resource} onChange={setResource} />
        </>
      }
      bodyClassName="p-0"
    >
      {!scan.data && scan.error ? (
        <ErrorNote error={scan.error} onRetry={scan.refetch} what="the top movers" />
      ) : !scan.data ? (
        <div className="space-y-2 p-5" role="status" aria-label="Loading top movers">
          <Skeleton className="h-7" />
          <Skeleton className="h-7" />
          <Skeleton className="h-7" />
        </div>
      ) : movers.length === 0 ? (
        <p className="py-8 text-center text-[13px] text-subtle">
          No open recommendation changes requested {FLEET_RESOURCE_LABELS[resource] === 'CPU' ? 'CPU' : 'memory'}
          {view.clusters.length + view.namespaces.length > 0 ? ' with these filters' : ''}.
        </p>
      ) : (
        <>
          <Scroller>
            <table className="w-full text-[13px]">
              <thead>
                <tr className="border-b border-border text-[10.5px] uppercase tracking-wider text-subtle">
                  <th className={cn(th, 'pl-5 text-left')}>Workload</th>
                  {showCluster && <th className={cn(th, 'text-left')}>Cluster</th>}
                  <th className={cn(th, 'text-right')}>Replicas</th>
                  <th className={cn(th, 'text-right')}>Requested → recommended</th>
                  <th className={cn(th, 'text-right', !showCost && 'pr-5')}>Change</th>
                  {showCost && <th className={cn(th, 'pr-5 text-right')}>Savings / month</th>}
                </tr>
              </thead>
              <tbody>
                {movers.map(({ row, requested, recommended, change }) => {
                  const replicas = replicasOrTime({ ...row, kind: row.workloadKind });
                  return (
                    <tr key={`${row.cluster}/${row.namespace}/${row.tailoring}`} className="border-b border-border/60 last:border-0 hover:bg-muted/50">
                      <td className="py-2 pl-5 pr-3">
                        <TailoringLink of={row} className="font-medium text-primary hover:underline">
                          {row.namespace}/{row.tailoring}
                        </TailoringLink>
                      </td>
                      {showCluster && <td className="whitespace-nowrap px-3 py-2 text-muted-foreground">{clusterLabel(row.cluster)}</td>}
                      <td className={num} title={replicas.title}>
                        {replicas.text}
                      </td>
                      <td className={cn(num, 'text-muted-foreground')}>
                        {formatAmount(requested)} → {formatAmount(recommended)} {unit}
                      </td>
                      <td className={cn(num, !showCost && 'pr-5', TONE_TEXT[changeTone(change)])}>
                        {formatSignedAmount(change)} {unit}
                        <span className="ml-2 inline-block w-16 text-[11.5px]">{formatChangePercent(requested > 0 ? (change / requested) * 100 : null)}</span>
                      </td>
                      {showCost && (
                        <td className={cn(num, 'pr-5', TONE_TEXT[changeTone(row.cost && -row.cost.netPerMonth)])} title="CPU and memory together">
                          {formatMoney(row.cost?.netPerMonth, scan.data?.pricing?.currency)}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Scroller>
          {scan.data.truncated && <p className="border-t border-border px-5 py-2.5 text-xs text-subtle">There are too many workloads to compare all of them.</p>}
          <RunningTimeNote rows={movers.map((m) => m.row)} className="border-t border-border px-5 py-2.5 text-xs text-subtle" />
        </>
      )}
    </Section>
  );
}
