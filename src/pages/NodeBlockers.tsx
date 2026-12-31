import { useState, type ReactNode } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Anchor, CircleCheck, Lock, X } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { ApiProblem } from '@/components/ApiProblem';
import { DataTable, type TableColumn } from '@/components/DataTable';
import { CompactSelect } from '@/components/detail/primitives';
import { errorMessage } from '@/components/detail/usageQueries';
import { BlockerFix, BlockerHolds, BlockerSaving, BlockerWhat } from '@/components/nodes/BlockerParts';
import { ClusterNodeNotes } from '@/components/nodes/ClusterNodeNotes';
import { NodeTable } from '@/components/nodes/NodeTable';
import { NodeTotals } from '@/components/nodes/NodeTotals';
import { EmptyState, PageBody, PageHeader, PageLoading } from '@/components/ops';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { mayReadNodes, nodeBlockersMissing } from '@/lib/access';
import { AUTOSCALER_FILTERS, clusterNotes, EFFECT_FILTERS, hiddenMatch, OUTCOME_FILTERS, picked, totalsByCurrency, whyNoBlockers, type Blocker, type ClusterNodes } from '@/lib/consolidation';
import { pluralCount } from '@/lib/format';
import { withClusters } from '@/lib/paths';
import { useSelectedClusters, useServer } from '@/lib/server';
import { cn } from '@/lib/utils';
import type { BlockerFilters, NodeFilters } from '@/lib/v2/api';
import { EndpointUnavailableError } from '@/lib/api';
import { isMissing } from '@/lib/v2/client';
import { blockersQuery, consolidationQuery, nodesQuery } from '@/lib/v2/queries';

const TABS = [
  { path: '/node-blockers', label: 'Blockers' },
  { path: '/node-blockers/nodes', label: 'Nodes' },
];

const TIMES = [
  { value: '', label: 'Now' },
  { value: 'true', label: 'Gone in the last 30 days' },
];
const BLOCKER_SORTS = [
  { value: '', label: 'Largest saving' },
  { value: 'nodes', label: 'Most nodes' },
  { value: 'since', label: 'Newest' },
];
const NODE_SORTS = [
  { value: '', label: 'Largest saving' },
  { value: 'price', label: 'Highest price' },
  { value: 'name', label: 'Name' },
];

function useFilters() {
  const [params, setParams] = useSearchParams();
  const set = (key: string, value: string) =>
    setParams((now) => {
      const next = new URLSearchParams(now);
      if (value) next.set(key, value);
      else next.delete(key);
      return next;
    });
  return [params, set] as const;
}

function SearchField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const [typed, setTyped] = useState(value);
  const apply = () => typed.trim() !== value && onChange(typed.trim());
  return (
    <form
      className="min-w-0"
      onSubmit={(e) => {
        e.preventDefault();
        apply();
      }}
    >
      <Input aria-label={label} placeholder={`${label}, then Enter`} value={typed} onChange={(e) => setTyped(e.target.value)} onBlur={apply} className="h-7 w-64" />
    </form>
  );
}

/** The frame of both tabs. The lists come only where a report exists, because without one they say nothing. */
function NodesFrame({ active, children }: { active: string; children: (clusters: ClusterNodes[]) => ReactNode }) {
  const { info, showClusters } = useServer();
  const [selected] = useSelectedClusters();
  const missing = nodeBlockersMissing(info);
  const allowed = mayReadNodes(info);
  const { data, error, refetch, dataUpdatedAt } = useQuery({ ...consolidationQuery(selected), enabled: !!info && missing === undefined && allowed });
  let body;
  if (missing !== undefined) {
    body = (
      <EmptyState icon={<Anchor />} title="This server can’t check the nodes">
        {missing}
      </EmptyState>
    );
  } else if (info && !allowed) {
    body = (
      <EmptyState icon={<Lock />} title="You may not see what keeps nodes from being removed">
        Everything about nodes needs the right to read at least one whole cluster. This access is limited to namespaces.
      </EmptyState>
    );
  } else if (!data) {
    // A cluster that isn't there is no error, so 404 is a server without the endpoint.
    if (error) body = <ApiProblem error={isMissing(error) ? new EndpointUnavailableError() : error} what="what keeps nodes from being removed" onRetry={refetch} />;
  } else {
    const items = data.items;
    body = (
      <>
        <NodeTotals items={items} now={dataUpdatedAt} />
        <ClusterNodeNotes notes={clusterNotes(items, dataUpdatedAt)} showCluster={showClusters || items.length > 1} />
        {items.some((i) => i.report) ? (
          <>
            <nav aria-label="Blockers and nodes" className="inline-flex overflow-hidden rounded-md border border-border text-[12px]">
              {TABS.map((tab, i) => (
                <Link
                  key={tab.path}
                  to={withClusters(tab.path, selected)}
                  aria-current={tab.path === active ? 'page' : undefined}
                  className={cn('px-3 py-1 transition-colors', i > 0 && 'border-l border-border', tab.path === active ? 'bg-accent text-foreground' : 'text-subtle hover:text-foreground')}
                >
                  {tab.label}
                </Link>
              ))}
            </nav>
            {children(items)}
          </>
        ) : (
          <NoBlockers clusters={items} />
        )}
        {!!error && (
          <p role="alert" className="text-xs text-warn [overflow-wrap:anywhere]">
            Could not load the latest report: {errorMessage(error)}
          </p>
        )}
      </>
    );
  }
  return (
    <>
      <PageHeader crumbs={[{ label: 'Node blockers' }]} description="What keeps Karpenter and the Cluster Autoscaler from removing nodes. Sartor only reports it." clusters="switch" />
      {body ? <PageBody>{body}</PageBody> : <PageLoading label="Loading what holds the nodes" />}
    </>
  );
}

function NoBlockers({ clusters }: { clusters: ClusterNodes[] }) {
  const { title, text, good } = whyNoBlockers(clusters);
  return (
    <EmptyState icon={good ? <CircleCheck className="text-good" /> : <Anchor />} title={title}>
      {text}
    </EmptyState>
  );
}

function Paged({ query, noun, rows, empty, children }: { query: { error: unknown; refetch: () => unknown; hasNextPage: boolean; fetchNextPage: () => unknown; isFetchingNextPage: boolean; data?: { pages: { total: number }[] } }; noun: string; rows?: number; empty: ReactNode; children: ReactNode }) {
  if (rows === undefined) return query.error ? <ApiProblem error={query.error} what={`the ${noun}s`} onRetry={query.refetch} /> : <PageLoading label={`Loading the ${noun}s`} />;
  return (
    <>
      {rows === 0 ? (
        empty
      ) : (
        <>
          <p role="status" className="text-[13px] text-muted-foreground">
            {pluralCount(query.data?.pages[0]?.total ?? rows, noun)}
          </p>
          {children}
        </>
      )}
      {!!query.error && (
        <p role="alert" className="text-xs text-warn [overflow-wrap:anywhere]">
          Could not load the latest {noun}s: {errorMessage(query.error)}
        </p>
      )}
      {query.hasNextPage && (
        <Button variant="outline" size="sm" disabled={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>
          {query.isFetchingNextPage ? 'Loading…' : `Load more ${noun}s`}
        </Button>
      )}
    </>
  );
}

function CurrencyNote({ clusters, sort }: { clusters: ClusterNodes[]; sort: string }) {
  const totals = totalsByCurrency(clusters);
  if (sort === 'nodes' || sort === 'since' || sort === 'name' || totals.length < 2) return null;
  return <p className="text-xs text-subtle">The clusters {totals.every((t) => t.currency) ? 'have' : 'may have'} different currencies, and the amounts are sorted as plain numbers. Pick a cluster to compare them.</p>;
}

const blockerColumns = (cluster: boolean, search: string): TableColumn<Blocker>[] => [
  { key: 'object', label: 'Blocker', className: 'align-top', render: (b) => <BlockerWhat blocker={b} cluster={cluster} hidden={hiddenMatch(b, search)} /> },
  { key: 'nodes', label: 'Holds', className: 'align-top', render: (b) => <BlockerHolds blocker={b} /> },
  { key: 'fix', label: 'Fix', className: 'align-top', render: (b) => <BlockerFix fix={b.fix} effect={b.effect} /> },
  { key: 'alone', label: 'Saves if only this is fixed', className: 'align-top', render: (b) => <BlockerSaving blocker={b} /> },
];

function Blockers({ clusters }: { clusters: ClusterNodes[] }) {
  const { showClusters } = useServer();
  const [selected] = useSelectedClusters();
  const [params, set] = useFilters();
  const value = (key: string) => params.get(key) ?? '';
  const filters: BlockerFilters = {
    cluster: selected,
    autoscaler: picked(AUTOSCALER_FILTERS, params.get('autoscaler')),
    effect: picked(EFFECT_FILTERS, params.get('effect')),
    search: value('search') || undefined,
    resolved: value('resolved') === 'true' || undefined,
    sort: picked<NonNullable<BlockerFilters['sort']>>(BLOCKER_SORTS, params.get('sort'))?.[0],
  };
  const query = useInfiniteQuery(blockersQuery(filters));
  const rows = query.data?.pages.flatMap((p) => p.items);
  const filtered = !!(filters.autoscaler || filters.effect || filters.search);
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <CompactSelect label="Show" value={value('resolved')} options={TIMES} onChange={(v) => set('resolved', v)} />
        <CompactSelect label="Effect" value={value('effect')} options={EFFECT_FILTERS} onChange={(v) => set('effect', v)} />
        <CompactSelect label="Autoscaler" value={value('autoscaler')} options={AUTOSCALER_FILTERS} onChange={(v) => set('autoscaler', v)} />
        <CompactSelect label="Sort by" value={value('sort')} options={BLOCKER_SORTS} onChange={(v) => set('sort', v)} />
        <SearchField key={value('search')} label="Object or workload" value={value('search')} onChange={(v) => set('search', v)} />
      </div>
      <Paged
        query={query}
        noun="blocker"
        rows={rows?.length}
        empty={
          filtered ? (
            <EmptyState icon={<Anchor />} title="No blockers like this">
              Choose another effect, autoscaler, name or cluster.
            </EmptyState>
          ) : filters.resolved ? (
            <EmptyState icon={<Anchor />} title="None has gone in the last 30 days" />
          ) : (
            <NoBlockers clusters={clusters} />
          )
        }
      >
        {!filters.resolved && <CurrencyNote clusters={clusters} sort={value('sort')} />}
        {filters.resolved && <p className="text-xs text-subtle">These are gone. The amounts are what was known when they were last seen, not what was saved.</p>}
        <DataTable data={rows ?? []} columns={blockerColumns(showClusters, value('search'))} searchable={false} />
      </Paged>
    </>
  );
}

function Nodes({ clusters }: { clusters: ClusterNodes[] }) {
  const { showClusters } = useServer();
  const [selected] = useSelectedClusters();
  const [params, set] = useFilters();
  const value = (key: string) => params.get(key) ?? '';
  const sort = picked<NonNullable<NodeFilters['sort']>>(NODE_SORTS, params.get('sort'))?.[0];
  const filters: NodeFilters = {
    cluster: selected,
    autoscaler: picked(AUTOSCALER_FILTERS, params.get('autoscaler')),
    outcome: picked(OUTCOME_FILTERS, params.get('outcome')),
    blocker: value('blocker') || undefined,
    search: value('search') || undefined,
    sort,
    order: sort === 'name' ? 'asc' : undefined,
  };
  const query = useInfiniteQuery(nodesQuery(filters));
  const rows = query.data?.pages.flatMap((p) => p.items);
  const blocker = rows?.flatMap((n) => n.blockers).find((b) => b.id === filters.blocker);
  const filtered = !!(filters.autoscaler || filters.outcome || filters.search || filters.blocker);
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <CompactSelect label="Can it go?" value={value('outcome')} options={OUTCOME_FILTERS} onChange={(v) => set('outcome', v)} />
        <CompactSelect label="Autoscaler" value={value('autoscaler')} options={AUTOSCALER_FILTERS} onChange={(v) => set('autoscaler', v)} />
        <CompactSelect label="Sort by" value={value('sort')} options={NODE_SORTS} onChange={(v) => set('sort', v)} />
        <SearchField key={value('search')} label="Node or pool" value={value('search')} onChange={(v) => set('search', v)} />
        {filters.blocker && (
          <Button variant="outline" size="sm" className="h-7 max-w-full gap-1.5 text-xs" onClick={() => set('blocker', '')} aria-label="Show the nodes of all blockers">
            <span className="truncate">Held by {blocker ? `${blocker.object.kind} ${blocker.object.name}` : 'one blocker'}</span>
            <X className="h-3 w-3 shrink-0" />
          </Button>
        )}
      </div>
      <Paged
        query={query}
        noun="node"
        rows={rows?.length}
        empty={
          <EmptyState icon={<Anchor />} title={filtered ? 'No nodes like this' : 'No nodes'}>
            {filtered ? 'Choose others, or another name or cluster.' : 'The report has no nodes. Nodes that the provider runs for single pods are left out.'}
          </EmptyState>
        }
      >
        <CurrencyNote clusters={clusters} sort={value('sort')} />
        <NodeTable nodes={rows ?? []} showCluster={showClusters} />
      </Paged>
    </>
  );
}

export const BlockersPage = () => <NodesFrame active="/node-blockers">{(clusters) => <Blockers clusters={clusters} />}</NodesFrame>;

export const NodesPage = () => <NodesFrame active="/node-blockers/nodes">{(clusters) => <Nodes clusters={clusters} />}</NodesFrame>;
