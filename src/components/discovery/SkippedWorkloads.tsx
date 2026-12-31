import { useState } from 'react';
import type { DiscoverySkipped } from '@/lib/api';
import { skipReason } from '@/lib/discovery';
import { DASH, formatCount } from '@/lib/format';
import { Section } from '../detail/primitives';
import { Pill } from '../ops';
import { Button } from '../ui/button';

const FIRST_ROWS = 10;
const MORE_ROWS = 50;

/** Workloads the totals leave out; those a complete report would have come first. */
export function SkippedWorkloads({ skipped, cluster }: { skipped: DiscoverySkipped[]; cluster?: boolean }) {
  const [limit, setLimit] = useState(FIRST_ROWS);
  if (skipped.length === 0) return null;
  const sorted = [...skipped].sort((a, b) => Number(skipReason(b.reason).missing ?? false) - Number(skipReason(a.reason).missing ?? false));
  const rest = sorted.length - limit;
  return (
    <Section id="discovery-skipped" title={`Skipped workloads (${formatCount(skipped.length)})`} description="Not part of the totals." bodyClassName="p-0">
      <ul>
        {sorted.slice(0, limit).map((w, i) => {
          const reason = skipReason(w.reason);
          return (
            <li key={`${w.namespace}/${w.kind}/${w.name}/${i}`} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-border/60 px-5 py-2 text-[13px] last:border-0">
              <span className="font-medium [overflow-wrap:anywhere]">{w.name || DASH}</span>
              <span className="text-xs text-subtle">
                {cluster && w.cluster ? `${w.cluster} · ` : ''}
                {w.namespace || DASH} · {w.kind || DASH}
              </span>
              <Pill tone={reason.missing ? 'warn' : 'neutral'}>{reason.label}</Pill>
              {w.message && <span className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{w.message}</span>}
            </li>
          );
        })}
      </ul>
      {rest > 0 && (
        <Button variant="ghost" size="sm" className="m-2" onClick={() => setLimit((n) => n + MORE_ROWS)}>
          Show {formatCount(Math.min(rest, MORE_ROWS))} more of {formatCount(rest)}
        </Button>
      )}
    </Section>
  );
}
