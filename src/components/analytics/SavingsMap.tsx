import { useMemo } from 'react';
import { Link } from 'react-router';
import { tailoringPath } from '@/lib/analytics';
import { formatAmount, formatCount, formatSignedAmount } from '@/lib/format';
import { squarify } from '@/lib/treemap';
import { cn } from '@/lib/utils';
import type { GroupLevel, SavingsGroupView, SavingsResource } from '@/lib/workloadFacets';
import { Eyebrow, Skeleton } from '../ops';

export type SavingsMapView = 'treemap' | 'bars';

/** Tiles beyond this are left out so each stays readable; the caption says so. */
const MAX_TILES = 40;
const MAX_BARS = 60;

export interface SavingsMapProps {
  groups: SavingsGroupView[];
  level: GroupLevel;
  resource: SavingsResource;
  onResource: (resource: SavingsResource) => void;
  view: SavingsMapView;
  onView: (view: SavingsMapView) => void;
  /** Narrows the explorer to a cluster / namespace group. */
  onDrill: (group: SavingsGroupView) => void;
  loading?: boolean;
  error?: string;
  partial?: boolean;
  className?: string;
}

function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-md border border-border bg-muted p-0.5">
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          aria-pressed={value === v}
          onClick={() => onChange(v)}
          className={cn(
            'rounded px-2 py-0.5 text-[11px] font-medium focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
            value === v ? 'bg-background text-foreground shadow-sm ring-1 ring-border' : 'text-subtle hover:text-foreground',
          )}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

function groupTitle(g: SavingsGroupView, unit: string): string {
  const change = formatSignedAmount(-g.net);
  const parts = [`${g.label}: ${change} ${unit}`, `${formatAmount(g.requested)} → ${formatAmount(g.recommended)} ${unit}`, `${formatCount(g.workloads)} workload${g.workloads === 1 ? '' : 's'}`];
  if (g.conflicts > 0) parts.push(`${formatCount(g.conflicts)} with autoscaler conflicts`);
  return parts.join(' · ');
}

function tileColor(g: SavingsGroupView, max: number): string {
  const strength = max > 0 ? Math.min(1, Math.abs(g.net) / max) : 0;
  const alpha = (0.22 + 0.6 * Math.sqrt(strength)).toFixed(2);
  return g.net > 0 ? `rgb(16 185 129 / ${alpha})` : `rgb(245 158 11 / ${alpha})`;
}

function GroupLink({ group, onDrill, className, style, children }: { group: SavingsGroupView; onDrill: (g: SavingsGroupView) => void; className?: string; style?: React.CSSProperties; children: React.ReactNode }) {
  if (group.tailoring !== undefined && group.tailoringNamespace !== undefined) {
    return (
      <Link to={tailoringPath(group.tailoringNamespace, group.tailoring)} className={className} style={style}>
        {children}
      </Link>
    );
  }
  return (
    <button type="button" onClick={() => onDrill(group)} className={className} style={style}>
      {children}
    </button>
  );
}

function Treemap({ groups, unit, onDrill }: { groups: SavingsGroupView[]; unit: string; onDrill: (g: SavingsGroupView) => void }) {
  const rects = useMemo(() => squarify(groups, (g) => Math.abs(g.net), 3.2), [groups]);
  const max = groups.reduce((m, g) => Math.max(m, Math.abs(g.net)), 0);
  return (
    <div className="relative h-[168px] overflow-hidden rounded-md bg-muted/40">
      {rects.map(({ item: g, left, top, width, height }) => {
        const title = groupTitle(g, unit);
        const showLabel = width > 7 && height > 18;
        const showValue = width > 5 && height > 34;
        return (
          <GroupLink
            key={g.key}
            group={g}
            onDrill={onDrill}
            style={{ left: `${left}%`, top: `${top}%`, width: `${width}%`, height: `${height}%` }}
            className="group absolute block p-px text-left focus:outline-none"
          >
            <span
              title={title}
              aria-label={title}
              className="flex h-full w-full flex-col justify-between overflow-hidden rounded-[3px] px-2 py-1.5 ring-inset ring-foreground/60 group-hover:ring-1 group-focus-visible:ring-2"
              style={{ background: tileColor(g, max) }}
            >
              {showLabel && <span className="truncate text-[11.5px] font-medium text-foreground">{g.label}</span>}
              {showValue && (
                <span className="truncate whitespace-nowrap font-mono text-[11px] tabular-nums text-foreground/80">
                  {formatSignedAmount(-g.net)} {unit}
                  {g.conflicts > 0 && <span className="ml-1 text-warn">▲{formatCount(g.conflicts)}</span>}
                </span>
              )}
            </span>
          </GroupLink>
        );
      })}
    </div>
  );
}

function Bars({ groups, unit, onDrill }: { groups: SavingsGroupView[]; unit: string; onDrill: (g: SavingsGroupView) => void }) {
  const max = groups.reduce((m, g) => Math.max(m, Math.abs(g.net)), 0);
  return (
    <ul className="h-[168px] space-y-1 overflow-y-auto pr-1">
      {groups.map((g) => {
        const title = groupTitle(g, unit);
        const width = max > 0 ? Math.max(1, (Math.abs(g.net) / max) * 100) : 0;
        return (
          <li key={g.key}>
            <GroupLink group={g} onDrill={onDrill} className="grid w-full grid-cols-[minmax(0,11rem)_1fr_5.5rem] items-center gap-2 rounded px-1 py-0.5 text-left hover:bg-accent/50">
              <span className="truncate font-mono text-[11.5px] text-muted-foreground" title={title}>
                {g.label}
              </span>
              <span className="h-2.5 rounded-sm bg-muted">
                <span className={cn('block h-full rounded-sm', g.net > 0 ? 'bg-good/80' : 'bg-warn/80')} style={{ width: `${width}%` }} />
              </span>
              <span className={cn('whitespace-nowrap text-right font-mono text-[11.5px] tabular-nums', g.net > 0 ? 'text-good' : 'text-warn')}>
                {formatSignedAmount(-g.net)}
              </span>
            </GroupLink>
          </li>
        );
      })}
    </ul>
  );
}

/** Where the request changes sit: a treemap or bars of cluster / namespace groups (or workloads once narrowed). */
export function SavingsMap({ groups, level, resource, onResource, view, onView, onDrill, loading, error, partial, className }: SavingsMapProps) {
  const unit = resource === 'cpu' ? 'cores' : 'GiB';
  const limit = view === 'treemap' ? MAX_TILES : MAX_BARS;
  const shown = groups.slice(0, limit);
  const savings = groups.filter((g) => g.net > 0).length;
  const increases = groups.length - savings;
  const caption = level === 'workload' ? 'by workload' : 'by cluster / namespace';

  return (
    <section aria-label="Savings map" className={cn('min-w-0', className)}>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <Eyebrow>Savings map</Eyebrow>
        <span className="text-[11px] text-subtle">{caption}</span>
        <span className="flex items-center gap-2 text-[11px] text-subtle">
          <span className="inline-flex items-center gap-1">
            <span aria-hidden className="h-2 w-2 rounded-sm bg-good" /> frees {formatCount(savings)}
          </span>
          <span className="inline-flex items-center gap-1">
            <span aria-hidden className="h-2 w-2 rounded-sm bg-warn" /> adds {formatCount(increases)}
          </span>
        </span>
        <div className="ml-auto flex items-center gap-2">
          <Segmented label="Resource" value={resource} onChange={onResource} options={[['cpu', 'CPU'], ['memory', 'Memory']]} />
          <Segmented label="Chart" value={view} onChange={onView} options={[['treemap', 'Treemap'], ['bars', 'Bars']]} />
        </div>
      </div>
      {loading ? (
        <Skeleton className="h-[168px]" />
      ) : error ? (
        <div className="grid h-[168px] place-items-center rounded-md border border-dashed border-border px-4 text-center text-xs text-subtle">
          The savings map is unavailable: {error}
        </div>
      ) : groups.length === 0 ? (
        <div className="grid h-[168px] place-items-center rounded-md border border-dashed border-border px-4 text-center text-xs text-subtle">
          No request changes among the matching workloads.
        </div>
      ) : view === 'treemap' ? (
        <Treemap groups={shown} unit={unit} onDrill={onDrill} />
      ) : (
        <Bars groups={shown} unit={unit} onDrill={onDrill} />
      )}
      {!loading && !error && (groups.length > shown.length || partial) && (
        <p className="mt-1 text-[11px] text-subtle">
          {groups.length > shown.length && `Largest ${formatCount(shown.length)} of ${formatCount(groups.length)} groups. `}
          {partial && 'Based on the first rows only.'}
        </p>
      )}
    </section>
  );
}
