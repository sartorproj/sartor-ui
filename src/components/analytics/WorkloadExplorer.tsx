import { useId, type ReactNode } from 'react';
import { AlertTriangle, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Info, RefreshCw, SearchX, X } from 'lucide-react';
import { clusterLabel } from '@/lib/analytics';
import { formatCount } from '@/lib/format';
import { cn } from '@/lib/utils';
import { DIRECTION_LABELS, rangeText } from '@/lib/workloadDisplay';
import { activeFilterCount, hasActiveFilters, isFilterableValue, PAGE_SIZES, toggleValue, WORKLOAD_SORT_KEYS, type WorkloadFilters } from '@/lib/workloadQuery';
import { Button } from '../ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { EmptyState } from '../ops';
import { PricingNote } from '../PricingNote';
import { RunningTimeNote } from '../RunningTimeNote';
import { ClusterBars } from './ClusterBars';
import { SavingsHeadline } from './SavingsHeadline';
import { SavingsMap } from './SavingsMap';
import { errorMessage, type WorkloadExplorer } from './useWorkloadExplorer';
import { WorkloadTable, WorkloadTableSkeleton } from './WorkloadTable';

const SORT_LABELS: Record<string, string> = {
  workloadName: 'workload',
  cluster: 'cluster',
  workloadKind: 'kind',
  replicas: 'replicas',
  'cpu.totalRequestedCores': 'requested CPU',
  'cpu.netPercent': 'CPU change',
  'memory.totalRequestedGiB': 'requested memory',
  'memory.netPercent': 'memory change',
  'cpu.netCores': 'net cores',
  'memory.netGiB': 'net GiB',
};

function sortLabel(sort: string): string {
  return Object.hasOwn(SORT_LABELS, sort) ? SORT_LABELS[sort] : (WORKLOAD_SORT_KEYS as readonly string[]).includes(sort) ? sort : 'net cores';
}

export function Banner({ tone = 'info', children, onDismiss }: { tone?: 'info' | 'warn'; children: React.ReactNode; onDismiss?: () => void }) {
  return (
    <div
      role={tone === 'warn' ? 'alert' : 'status'}
      className={cn(
        'flex items-start gap-2 border-b px-5 py-2 text-xs',
        tone === 'warn' ? 'border-warn/30 bg-warn/10 text-warn' : 'border-info/30 bg-info/10 text-info',
      )}
    >
      {tone === 'warn' ? <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> : <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
      <div className="min-w-0 flex-1 break-words">{children}</div>
      {onDismiss && (
        <button type="button" onClick={onDismiss} aria-label="Dismiss" className="shrink-0 opacity-70 hover:opacity-100">
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

interface Chip {
  key: string;
  label: string;
  remove: Partial<WorkloadFilters>;
}

function filterChips(f: WorkloadFilters): Chip[] {
  const chips: Chip[] = [];
  for (const c of f.clusters) chips.push({ key: `c:${c}`, label: `cluster: ${clusterLabel(c)}`, remove: { clusters: toggleValue(f.clusters, c) } });
  for (const n of f.namespaces) chips.push({ key: `n:${n}`, label: `ns: ${n}`, remove: { namespaces: toggleValue(f.namespaces, n) } });
  for (const k of f.kinds) chips.push({ key: `k:${k}`, label: `kind: ${k}`, remove: { kinds: toggleValue(f.kinds, k) } });
  for (const d of f.directions) chips.push({ key: `d:${d}`, label: DIRECTION_LABELS[d].toLowerCase(), remove: { directions: toggleValue(f.directions, d) } });
  for (const a of f.autoscalers) chips.push({ key: `a:${a}`, label: a === 'none' ? 'no autoscaler' : a, remove: { autoscalers: toggleValue(f.autoscalers, a) } });
  if (f.conflicts !== undefined) chips.push({ key: 'conflicts', label: f.conflicts ? 'has conflicts' : 'no conflicts', remove: { conflicts: undefined } });
  if (f.included !== undefined) chips.push({ key: 'included', label: f.included ? 'included' : 'excluded', remove: { included: undefined } });
  if (f.search) chips.push({ key: 'search', label: `“${f.search}”`, remove: { search: '' } });
  return chips;
}

const MAX_CHIPS = 4;

/** Removable chips of the active filters, for the page header. */
export function FilterChips({ explorer }: { explorer: WorkloadExplorer }) {
  const chips = filterChips(explorer.state);
  if (chips.length === 0) return null;
  const shown = chips.slice(0, MAX_CHIPS);
  return (
    <div className="hidden min-w-0 items-center gap-1.5 overflow-hidden lg:flex">
      {shown.map((chip) => (
        <span key={chip.key} className="inline-flex max-w-[14rem] shrink-0 items-center gap-1 rounded border border-border bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
          <span className="truncate">{chip.label}</span>
          <button type="button" aria-label={`Remove filter ${chip.label}`} onClick={() => explorer.updateFilters(chip.remove)} className="shrink-0 hover:text-foreground">
            <X className="h-3 w-3" />
          </button>
        </span>
      ))}
      {chips.length > shown.length && <span className="shrink-0 text-[11px] text-subtle">+{chips.length - shown.length}</span>}
    </div>
  );
}

function Footer({ explorer }: { explorer: WorkloadExplorer }) {
  const { report, state } = explorer;
  const rowsLabelId = useId();
  if (!report) return null;
  const count = report.workloads.length;
  const atStart = state.offset === 0;
  const atEnd = report.nextOffset === null || state.offset + state.limit >= report.total;
  const pages = Math.max(1, Math.ceil(report.total / state.limit));
  const pageNumber = Math.min(pages, Math.floor(state.offset / state.limit) + 1);
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-3 border-t border-border bg-panel px-5 py-2 text-[11.5px] text-subtle">
      <span className="whitespace-nowrap font-mono tabular-nums">
        {rangeText(state.offset, count, report.total)} rows · sorted by {sortLabel(state.sort)} {state.order === 'asc' ? '↑' : '↓'}
      </span>
      {explorer.page.isFetching && <RefreshCw aria-label="Updating" className="h-3 w-3 animate-spin" />}
      <div className="ml-auto flex items-center gap-2">
        <div className="flex items-center gap-1.5">
          <span id={rowsLabelId}>Rows</span>
          <Select value={String(state.limit)} onValueChange={(v) => explorer.setLimit(Number(v))}>
            <SelectTrigger aria-labelledby={rowsLabelId} className="h-6 w-auto gap-1 rounded border-border px-1 font-mono text-[11px] text-foreground [&_svg]:h-3 [&_svg]:w-3">
              <SelectValue>{state.limit}</SelectValue>
            </SelectTrigger>
            <SelectContent className="min-w-[4rem]">
              {[...new Set([...PAGE_SIZES, state.limit])].sort((a, b) => a - b).map((n) => (
                <SelectItem key={n} value={String(n)} className="font-mono text-[11px]">
                  {n}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <span className="whitespace-nowrap font-mono tabular-nums">
          page {formatCount(pageNumber)} / {formatCount(pages)}
        </span>
        <div className="flex">
          <Button variant="ghost" size="icon" className="h-6 w-6" aria-label="First page" disabled={atStart} onClick={() => explorer.setOffset(0)}>
            <ChevronsLeft className="h-3.5 w-3.5" />
          </Button>
          <Button variant="ghost" size="icon" className="h-6 w-6" aria-label="Previous page" disabled={atStart} onClick={() => explorer.setOffset(state.offset - state.limit)}>
            <ChevronLeft className="h-3.5 w-3.5" />
          </Button>
          <Button variant="ghost" size="icon" className="h-6 w-6" aria-label="Next page" disabled={atEnd} onClick={() => explorer.setOffset(report.nextOffset ?? state.offset + state.limit)}>
            <ChevronRight className="h-3.5 w-3.5" />
          </Button>
          <Button variant="ghost" size="icon" className="h-6 w-6" aria-label="Last page" disabled={atEnd} onClick={() => explorer.setOffset(explorer.lastOffset)}>
            <ChevronsRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </div>
  );
}

function TableArea({ explorer }: { explorer: WorkloadExplorer }) {
  const { page, report, state } = explorer;
  if (!report) {
    if (page.error && !explorer.rejected) {
      return (
        <div className="p-5">
          <EmptyState icon={<AlertTriangle />} title="Could not load workloads">
            <p>{errorMessage(page.error)}</p>
            <Button variant="outline" size="sm" className="mt-3" onClick={() => page.refetch()}>
              Retry
            </Button>
          </EmptyState>
        </div>
      );
    }
    if (explorer.rejected) {
      return (
        <div className="p-5">
          <EmptyState icon={<AlertTriangle />} title="The server rejected the request">
            {explorer.rejected.message}
          </EmptyState>
        </div>
      );
    }
    return <WorkloadTableSkeleton />;
  }
  if (explorer.pastEnd) {
    return (
      <div className="p-5">
        <EmptyState icon={<SearchX />} title="This page is past the last row">
          <p>
            {formatCount(report.total)} workloads match, fewer than this page starts at ({formatCount(state.offset + 1)}).
          </p>
          <Button variant="outline" size="sm" className="mt-3" onClick={() => explorer.setOffset(explorer.lastOffset)}>
            Go to the last page
          </Button>
        </EmptyState>
      </div>
    );
  }
  if (report.workloads.length === 0) {
    const filtered = hasActiveFilters(state);
    return (
      <div className="p-5">
        <EmptyState icon={<SearchX />} title={filtered ? 'No workloads match these filters' : 'No Tailorings yet'}>
          {filtered ? (
            <>
              <p>
                {activeFilterCount(state)} active filter{activeFilterCount(state) === 1 ? '' : 's'} leave nothing to show.
              </p>
              <Button variant="outline" size="sm" className="mt-3" onClick={explorer.resetFilters}>
                Clear filters
              </Button>
            </>
          ) : (
            'Create a Tailoring for a workload and its savings show up here once it is analyzed.'
          )}
        </EmptyState>
      </div>
    );
  }
  return (
    <WorkloadTable
      rows={report.workloads}
      sort={state.sort}
      order={state.order}
      onSort={explorer.setSort}
      currency={report.pricing?.currency}
      expanded={explorer.expanded}
      onToggle={explorer.toggleExpanded}
      stale={page.isPlaceholderData}
    />
  );
}

function AttentionBanner({ explorer }: { explorer: WorkloadExplorer }) {
  const attention = explorer.derived?.attention;
  if (!attention || (attention.under === 0 && attention.conflicts === 0)) return null;
  const { state } = explorer;
  const parts: React.ReactNode[] = [];
  if (attention.under > 0) {
    parts.push(
      <button key="under" type="button" className="underline-offset-2 hover:underline" onClick={() => explorer.updateFilters({ directions: ['under'] })}>
        {formatCount(attention.under)} under-provisioned
      </button>,
    );
  }
  if (attention.conflicts > 0) {
    parts.push(
      <button key="conflicts" type="button" className="underline-offset-2 hover:underline" onClick={() => explorer.updateFilters({ conflicts: true })}>
        {formatCount(attention.conflicts)} with autoscaler conflicts
      </button>,
    );
  }
  const focused = state.directions.length === 1 && state.directions[0] === 'under';
  if (focused || state.conflicts === true) return null;
  return (
    <div className="flex items-center gap-2 border-b border-border px-5 py-1.5 text-[11.5px] text-warn">
      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
      <span className="flex flex-wrap gap-x-1">
        Needs attention:
        {parts.map((p, i) => (
          <span key={i}>
            {i > 0 && '· '}
            {p}
          </span>
        ))}
      </span>
    </div>
  );
}

/** Everything right of the filter sidebar on the savings tab. */
/** The explorer column; `after` is rendered below the footer, and the column then scrolls as one page. */
export function WorkloadExplorerMain({ explorer, after }: { explorer: WorkloadExplorer; after?: ReactNode }) {
  const { scan, derived, state } = explorer;
  const scanLoading = scan.isLoading;
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      {explorer.notice && (
        <Banner tone="warn" onDismiss={explorer.dismissNotice}>
          {explorer.notice}
        </Banner>
      )}
      <SavingsHeadline report={explorer.report} loading={!explorer.report && !explorer.page.error} />
      <PricingNote pricing={explorer.report?.pricing} className="border-b border-border px-5 py-2" />
      <AttentionBanner explorer={explorer} />
      <div className="grid shrink-0 grid-cols-1 gap-5 border-b border-border px-5 py-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <SavingsMap
          groups={derived?.map.groups ?? []}
          level={derived?.map.level ?? 'namespace'}
          resource={explorer.resource}
          onResource={explorer.setResource}
          view={explorer.mapView}
          onView={explorer.setMapView}
          onDrill={explorer.drill}
          loading={scanLoading}
          error={explorer.scanError}
          partial={scan.data?.truncated}
        />
        <ClusterBars
          clusters={derived?.clusters ?? []}
          selected={state.clusters}
          canFilter={(c) => isFilterableValue('cluster', c)}
          onToggle={(c) => explorer.updateFilters({ clusters: toggleValue(state.clusters, c) })}
          loading={scanLoading}
          error={explorer.scanError}
        />
      </div>
      <div className={cn('min-h-[22rem] overflow-auto', after ? 'max-h-[75vh] shrink-0' : 'flex-1')}>
        <TableArea explorer={explorer} />
      </div>
      <RunningTimeNote rows={explorer.report?.workloads ?? []} className="shrink-0 border-t border-border px-5 py-2 text-xs text-subtle" />
      <Footer explorer={explorer} />
      {after}
    </div>
  );
}
