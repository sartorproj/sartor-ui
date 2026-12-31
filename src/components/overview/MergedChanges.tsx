import { useMemo, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { Scroller } from '@/components/Scroller';
import type { FleetReport } from '@/lib/api';
import { clusterLabel } from '@/lib/analytics';
import { byEventSize, changeRequestLabel, formatDay } from '@/lib/fleet';
import { changeTone, DASH, formatCount, formatSignedAmount, isFiniteNumber, pluralCount, TONE_TEXT } from '@/lib/format';
import { useServer } from '@/lib/server';
import { cn } from '@/lib/utils';
import { tailoringName } from '@/lib/paths';
import { Section, Segmented } from '../detail/primitives';
import { Pill, type PillTone } from '../ops';
import { Button } from '../ui/button';
import { TailoringLink } from '../TailoringLink';

const FIRST_ROWS = 6;
const MORE_ROWS = 50;

const ORDER_OPTIONS = [
  { value: 'newest', label: 'Newest' },
  { value: 'largest', label: 'Largest' },
] as const;

const VERIFICATION: Record<string, { label: string; tone: PillTone }> = {
  AwaitingRollout: { label: 'Awaiting rollout', tone: 'neutral' },
  Observing: { label: 'Observing', tone: 'info' },
  Verified: { label: 'Verified', tone: 'good' },
  Regressed: { label: 'Regressed', tone: 'bad' },
  Inconclusive: { label: 'Inconclusive', tone: 'warn' },
};

function Size({ value, unit }: { value: number | undefined; unit: string }) {
  return (
    <td className={cn('whitespace-nowrap px-3 py-2 text-right font-mono tabular-nums', TONE_TEXT[changeTone(value)])} title={value === undefined ? 'The size of this change was not recorded' : undefined}>
      {isFiniteNumber(value) ? `${formatSignedAmount(value)} ${unit}` : DASH}
    </td>
  );
}

/** Every merge behind the chart markers, as a list. */
export function MergedChanges({ report }: { report: FleetReport }) {
  const [order, setOrder] = useState<(typeof ORDER_OPTIONS)[number]['value']>('newest');
  const [limit, setLimit] = useState(FIRST_ROWS);
  const { showClusters } = useServer();
  const { events, eventsFrom } = report;
  const sorted = useMemo(() => (order === 'largest' ? [...(events ?? [])].sort(byEventSize) : [...(events ?? [])].reverse()), [events, order]);
  if (!events) return null;

  const shown = sorted.slice(0, limit);
  const rest = sorted.length - shown.length;
  const showCluster = showClusters && events.some((e) => e.cluster);
  const showVerification = events.some((e) => e.verification);
  const incomplete = eventsFrom !== undefined && report.timestamps.length > 0 && eventsFrom > report.timestamps[0] + report.stepSeconds;
  const th = 'h-8 whitespace-nowrap px-3 font-semibold';

  return (
    <Section
      id="merged"
      title="Merged changes"
      description={`${pluralCount(events.length, 'pull or merge request')} of Sartor merged in this window${
        incomplete ? `. All are recorded since ${formatDay(eventsFrom)}; earlier ones can be missing` : ''
      }.`}
      actions={events.length > 1 ? <Segmented label="Order" options={ORDER_OPTIONS} value={order} onChange={setOrder} /> : undefined}
      bodyClassName="p-0"
    >
      {events.length === 0 ? (
        <p className="px-5 py-8 text-center text-[13px] text-subtle">
          Nothing merged in this window. A merged change shows up here and as a marker on the charts.
        </p>
      ) : (
        <>
          <Scroller className={cn(limit > FIRST_ROWS && 'max-h-[28rem] overflow-y-auto')}>
            <table className="w-full text-[13px]">
              <thead>
                <tr className="border-b border-border text-[10.5px] uppercase tracking-wider text-subtle">
                  <th className={cn(th, 'pl-5 text-left')}>Merged</th>
                  <th className={cn(th, 'text-left')}>Workload</th>
                  {showCluster && <th className={cn(th, 'text-left')}>Cluster</th>}
                  <th className={cn(th, 'text-left')}>Request</th>
                  {showVerification && <th className={cn(th, 'text-left')}>After rollout</th>}
                  <th className={cn(th, 'text-right')}>CPU</th>
                  <th className={cn(th, 'pr-5 text-right')}>Memory</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((e, i) => {
                  const verification = e.verification ? (VERIFICATION[e.verification] ?? { label: e.verification, tone: 'neutral' as const }) : undefined;
                  return (
                    <tr key={`${e.cluster}/${e.namespace}/${e.tailoring}/${e.number}/${i}`} className="border-b border-border/60 last:border-0 hover:bg-muted/50">
                      <td className="whitespace-nowrap py-2 pl-5 pr-3 text-muted-foreground">
                        {new Date(e.time * 1000).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                      </td>
                      <td className="px-3 py-2">
                        <TailoringLink of={e} className="font-medium text-primary hover:underline">
                          {tailoringName(e)}
                        </TailoringLink>
                      </td>
                      {showCluster && <td className="whitespace-nowrap px-3 py-2 text-muted-foreground">{clusterLabel(e.cluster)}</td>}
                      <td className="whitespace-nowrap px-3 py-2 font-mono text-[12px]">
                        {e.url ? (
                          <a href={e.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
                            {changeRequestLabel(e)}
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : (
                          changeRequestLabel(e)
                        )}
                      </td>
                      {showVerification && <td className="px-3 py-2">{verification && <Pill tone={verification.tone}>{verification.label}</Pill>}</td>}
                      <Size value={e.cpuCores} unit="cores" />
                      <Size value={e.memoryGiB} unit="GiB" />
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Scroller>
          {rest > 0 && (
            <div className="border-t border-border px-5 py-2">
              <Button variant="ghost" size="sm" onClick={() => setLimit((n) => n + MORE_ROWS)}>
                Show {formatCount(Math.min(rest, MORE_ROWS))} more of {formatCount(rest)}
              </Button>
            </div>
          )}
        </>
      )}
    </Section>
  );
}
