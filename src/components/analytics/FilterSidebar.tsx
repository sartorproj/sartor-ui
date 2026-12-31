import { useId, useState, type ReactNode } from 'react';
import { ChevronDown, Search, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { clusterLabel } from '@/lib/analytics';
import { formatCount } from '@/lib/format';
import { AUTOSCALER_FILTERS, WORKLOAD_DIRECTIONS, type AutoscalerFilter, type WorkloadDirection } from '@/lib/api';
import { activeFilterCount, isFilterableValue, MAX_SEARCH_LENGTH, toggleValue, type WorkloadFilters } from '@/lib/workloadQuery';
import type { FacetValue, WorkloadFacets } from '@/lib/workloadFacets';
import { useServer } from '@/lib/server';
import { DIRECTION_LABELS } from '@/lib/workloadDisplay';
import { Skeleton } from '../ops';

const DIRECTION_DOTS: Record<WorkloadDirection, string> = {
  over: 'bg-good',
  under: 'bg-warn',
  unchanged: 'bg-subtle',
  mixed: 'bg-info',
};

const AUTOSCALER_LABELS: Record<AutoscalerFilter, string> = { HPA: 'HPA', KEDA: 'KEDA', VPA: 'VPA', none: 'No autoscaler' };
const AUTOSCALER_TEXT: Record<AutoscalerFilter, string> = { HPA: 'text-hpa', KEDA: 'text-keda', VPA: 'text-vpa', none: 'text-muted-foreground' };

/** How many values a facet lists before "Show all". */
const COLLAPSED_VALUES = 8;

export interface FilterSidebarProps {
  filters: WorkloadFilters;
  /** Counts from the unfiltered scan; undefined while it loads or when it failed. */
  facets?: WorkloadFacets;
  facetsLoading?: boolean;
  /** The scan stopped at its row cap, so counts cover only part of the workloads. */
  facetsPartial?: boolean;
  facetsError?: string;
  searchValue: string;
  onSearch: (value: string) => void;
  onChange: (change: Partial<WorkloadFilters>) => void;
  onReset: () => void;
  className?: string;
}

function Section({ title, children, defaultOpen = true }: { title: string; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  return (
    <section className="border-b border-border px-4 py-3">
      <button
        type="button"
        className="flex w-full items-center justify-between text-[10.5px] font-semibold uppercase tracking-wider text-subtle hover:text-foreground"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
      >
        {title}
        <ChevronDown className={cn('h-3 w-3 transition-transform', !open && '-rotate-90')} />
      </button>
      <div id={id} hidden={!open} className="mt-2 space-y-0.5">
        {children}
      </div>
    </section>
  );
}

function FacetRow({
  label,
  count,
  checked,
  onToggle,
  loading,
  title,
  labelClassName,
  marker,
  disabled,
}: {
  disabled?: boolean;
  label: ReactNode;
  count?: number;
  checked: boolean;
  onToggle: () => void;
  loading?: boolean;
  title?: string;
  labelClassName?: string;
  marker?: ReactNode;
}) {
  return (
    <label
      title={title}
      className={cn(
        'flex items-center gap-2 rounded px-1.5 py-1 text-[12.5px]',
        disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer hover:bg-accent/60',
        checked && 'bg-accent/40',
        count === 0 && !checked && 'opacity-50',
      )}
    >
      <input type="checkbox" className="peer sr-only" checked={checked} disabled={disabled} onChange={onToggle} />
      <span
        aria-hidden
        className={cn(
          'grid h-3.5 w-3.5 shrink-0 place-items-center rounded-[3px] border peer-focus-visible:ring-2 peer-focus-visible:ring-ring',
          checked ? 'border-primary bg-primary text-primary-foreground' : 'border-zinc-500/60',
        )}
      >
        {checked && (
          <svg viewBox="0 0 12 12" className="h-2.5 w-2.5" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M2.5 6.5 5 9l4.5-6" />
          </svg>
        )}
      </span>
      {marker}
      <span className={cn('min-w-0 flex-1 truncate', checked ? 'text-foreground' : 'text-muted-foreground', labelClassName)}>{label}</span>
      {loading ? (
        <Skeleton className="h-3 w-6" />
      ) : (
        count !== undefined && <span className="shrink-0 font-mono text-[11px] tabular-nums text-subtle">{formatCount(count)}</span>
      )}
    </label>
  );
}

function ValueFacet({
  values,
  selected,
  onToggle,
  loading,
  emptyLabel,
  noun,
  facet,
}: {
  facet: 'cluster' | 'namespace' | 'kind';
  values: FacetValue[] | undefined;
  selected: string[];
  onToggle: (value: string) => void;
  loading?: boolean;
  emptyLabel: string;
  noun: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const [query, setQuery] = useState('');
  const known = values ?? selected.map((value) => ({ value, count: undefined as number | undefined }));
  if (loading && known.length === 0) {
    return (
      <div className="space-y-1.5 py-1" aria-label={`Loading ${noun}`}>
        <Skeleton className="h-4" />
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="h-4 w-5/6" />
      </div>
    );
  }
  if (known.length === 0) return <p className="px-1.5 py-1 text-xs text-subtle">None</p>;
  const q = query.trim().toLowerCase();
  const matching = q ? known.filter((v) => (v.value || emptyLabel).toLowerCase().includes(q)) : known;
  const shown = expanded || q ? matching : matching.slice(0, COLLAPSED_VALUES);
  const hidden = matching.length - shown.length;
  return (
    <>
      {known.length > COLLAPSED_VALUES * 1.5 && (
        <div className="relative mb-1">
          <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-subtle" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Filter ${noun}`}
            aria-label={`Filter ${noun}`}
            className="h-7 w-full rounded border border-border bg-muted pl-6 pr-2 text-xs placeholder:text-subtle focus:outline-none focus:ring-1 focus:ring-ring"
          />
        </div>
      )}
      {shown.map((v) => {
        const filterable = isFilterableValue(facet, v.value);
        return (
        <FacetRow
          key={v.value}
          label={v.value || emptyLabel}
          title={filterable ? v.value : `${v.value || emptyLabel} (cannot be filtered on)`}
          disabled={!filterable && !selected.includes(v.value)}
          labelClassName={cn('font-mono text-[12px]', !v.value && 'italic')}
          count={v.count}
          loading={loading && v.count === undefined}
          checked={selected.includes(v.value)}
          onToggle={() => onToggle(v.value)}
        />
        );
      })}
      {q && matching.length === 0 && <p className="px-1.5 py-1 text-xs text-subtle">No {noun} match</p>}
      {(hidden > 0 || (expanded && !q && known.length > COLLAPSED_VALUES)) && (
        <button type="button" className="px-1.5 pt-1 text-xs text-primary hover:underline" onClick={() => setExpanded((e) => !e)}>
          {hidden > 0 ? `Show ${formatCount(hidden)} more` : 'Show fewer'}
        </button>
      )}
    </>
  );
}

/** The left filter column of the savings explorer, with a count next to each value. */
export function FilterSidebar({
  filters,
  facets,
  facetsLoading,
  facetsPartial,
  facetsError,
  searchValue,
  onSearch,
  onChange,
  onReset,
  className,
}: FilterSidebarProps) {
  const { showClusters } = useServer();
  const active = activeFilterCount(filters);
  const countOf = <T extends string>(list: FacetValue<T>[] | undefined, value: T) => list?.find((v) => v.value === value)?.count ?? (list ? 0 : undefined);
  const flag = (key: 'conflicts' | 'included' | 'convertible', value: boolean) => onChange({ [key]: filters[key] === value ? undefined : value });

  return (
    <aside aria-label="Filters" className={cn('flex w-64 shrink-0 flex-col overflow-y-auto border-r border-border bg-panel', className)}>
      <div className="sticky top-0 z-10 border-b border-border bg-panel p-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-subtle" />
          <input
            type="search"
            value={searchValue}
            maxLength={MAX_SEARCH_LENGTH}
            onChange={(e) => onSearch(e.target.value)}
            placeholder="Search workloads"
            aria-label="Search workloads or Tailorings"
            className="h-8 w-full rounded-md border border-border bg-muted pl-8 pr-2 text-[12.5px] placeholder:text-subtle focus:outline-none focus:ring-1 focus:ring-ring"
          />
        </div>
        <div className="mt-2 flex h-5 items-center justify-between text-[11px] text-subtle">
          <span>{active === 0 ? 'No filters' : `${active} filter${active === 1 ? '' : 's'} active`}</span>
          {active > 0 && (
            <button type="button" onClick={onReset} className="inline-flex items-center gap-1 text-primary hover:underline">
              <X className="h-3 w-3" /> Clear
            </button>
          )}
        </div>
        {facetsError && <p className="mt-1 text-[11px] text-warn">Counts unavailable: {facetsError}</p>}
        {facetsPartial && !facetsError && <p className="mt-1 text-[11px] text-subtle">There are too many workloads to count all.</p>}
      </div>

      {(showClusters || filters.clusters.length > 0) && <Section title="Cluster">
        <ValueFacet
          values={facets?.clusters}
          selected={filters.clusters}
          loading={facetsLoading}
          emptyLabel={clusterLabel('')}
          noun="clusters"
          facet="cluster"
          onToggle={(v) => onChange({ clusters: toggleValue(filters.clusters, v) })}
        />
      </Section>}

      <Section title="Direction">
        {WORKLOAD_DIRECTIONS.map((d) => (
          <FacetRow
            key={d}
            label={DIRECTION_LABELS[d]}
            marker={<span aria-hidden className={cn('h-2 w-2 shrink-0 rounded-full', DIRECTION_DOTS[d])} />}
            count={countOf(facets?.directions, d)}
            loading={facetsLoading}
            checked={filters.directions.includes(d)}
            onToggle={() => onChange({ directions: toggleValue(filters.directions, d) })}
          />
        ))}
      </Section>

      <Section title="Status">
        <FacetRow
          label="Has conflicts"
          labelClassName={filters.conflicts === true ? undefined : 'text-warn'}
          count={facets?.conflicts.yes}
          loading={facetsLoading}
          checked={filters.conflicts === true}
          onToggle={() => flag('conflicts', true)}
        />
        <FacetRow
          label="No conflicts"
          count={facets?.conflicts.no}
          loading={facetsLoading}
          checked={filters.conflicts === false}
          onToggle={() => flag('conflicts', false)}
        />
        <FacetRow
          label="Included"
          count={facets?.included.yes}
          loading={facetsLoading}
          checked={filters.included === true}
          onToggle={() => flag('included', true)}
        />
        <FacetRow
          label="Excluded"
          title="Workloads without an analysis, replica count or current request"
          count={facets?.included.no}
          loading={facetsLoading}
          checked={filters.included === false}
          onToggle={() => flag('included', false)}
        />
      </Section>

      <Section title="Namespace">
        <ValueFacet
          values={facets?.namespaces}
          selected={filters.namespaces}
          loading={facetsLoading}
          emptyLabel="(none)"
          noun="namespaces"
          facet="namespace"
          onToggle={(v) => onChange({ namespaces: toggleValue(filters.namespaces, v) })}
        />
      </Section>

      <Section title="Autoscaler">
        {AUTOSCALER_FILTERS.map((k) => (
          <FacetRow
            key={k}
            label={AUTOSCALER_LABELS[k]}
            labelClassName={cn('font-medium', AUTOSCALER_TEXT[k])}
            count={countOf(facets?.autoscalers, k)}
            loading={facetsLoading}
            checked={filters.autoscalers.includes(k)}
            onToggle={() => onChange({ autoscalers: toggleValue(filters.autoscalers, k) })}
          />
        ))}
        {(filters.convertible !== undefined || !!facets?.convertible.yes) && (
          <FacetRow
            label="Target can be converted"
            title="A percentage target could become a fixed value, which allows lower requests"
            count={facets?.convertible.yes}
            loading={facetsLoading}
            checked={filters.convertible === true}
            onToggle={() => flag('convertible', true)}
          />
        )}
      </Section>

      <Section title="Workload kind">
        <ValueFacet
          values={facets?.kinds}
          selected={filters.kinds}
          loading={facetsLoading}
          emptyLabel="(unknown)"
          noun="kinds"
          facet="kind"
          onToggle={(v) => onChange({ kinds: toggleValue(filters.kinds, v) })}
        />
      </Section>
    </aside>
  );
}
