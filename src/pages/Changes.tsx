import { useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { ExternalLink, GitPullRequest } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { ApiProblem } from '@/components/ApiProblem';
import { PhasePill } from '@/components/changes/PhasePill';
import { DataTable, type TableColumn } from '@/components/DataTable';
import { CompactSelect } from '@/components/detail/primitives';
import { errorMessage } from '@/components/detail/usageQueries';
import { EmptyState, PageBody, PageHeader, PageLoading, Pill } from '@/components/ops';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { changeHistory, type ChangeView } from '@/lib/changeHistory';
import { approvalState, isPullRequest, keepsApprovals } from '@/lib/approval';
import { CHANGE_AGES, CHANGE_FILTERS, changePhase, phaseCounts, sinceDay, waitLabel } from '@/lib/changePhase';
import type { Tailoring } from '@/lib/api';
import { pluralCount } from '@/lib/format';
import { withClusters, workloadPath } from '@/lib/paths';
import { useSelectedClusters, useServer } from '@/lib/server';
import { usePendingApprovals } from '@/lib/usePendingApprovals';
import { changeRecord } from '@/lib/v2/adapters';
import { isUnavailable, type Schemas } from '@/lib/v2/client';
import { allChangesQuery } from '@/lib/v2/queries';

type ChangeRow = Schemas['Change'] & { view: ChangeView; workloadName: string; cluster: string; phaseLabel: string };

const rowOf = (c: Schemas['Change']): ChangeRow => ({
  ...c,
  view: changeHistory({ status: { changes: [changeRecord(c)] } } as unknown as Pick<Tailoring, 'status'>)[0],
  workloadName: `${c.workload.namespace}/${c.workload.name}`,
  cluster: c.workload.cluster,
  phaseLabel: changePhase(c.phase).label,
});

const detailPath = (c: Schemas['Change']) => `/changes/${encodeURIComponent(c.id)}`;

function useColumns(): TableColumn<ChangeRow>[] {
  const { showClusters } = useServer();
  const [selected] = useSelectedClusters();
  return [
    {
      key: 'workloadName',
      label: 'Workload',
      sortable: true,
      render: (c) => (
        <div className="max-w-[18rem]">
          <Link to={withClusters(workloadPath(c.workload), selected)} onClick={(e) => e.stopPropagation()} className="block truncate font-medium text-foreground hover:underline" title={c.workloadName}>
            {c.workloadName}
          </Link>
          <div className="truncate text-xs text-subtle">{[c.workload.kind, c.workload.component].filter(Boolean).join(' · ')}</div>
        </div>
      ),
    },
    {
      key: 'phaseLabel',
      label: 'State',
      sortable: true,
      render: (c) => (
        <div className="flex max-w-[20rem] flex-col items-start gap-1">
          <PhasePill phase={c.phase} />
          {c.approval?.state === 'approved' && c.phase === 'proposed' && <Pill tone="good">{approvalState('approved').label}</Pill>}
          {c.waitingFor && (
            <span className="line-clamp-2 min-w-[10rem] text-xs text-muted-foreground [overflow-wrap:anywhere]" title={c.waitingFor.message}>
              {waitLabel(c.waitingFor.code) ?? c.waitingFor.message}
            </span>
          )}
        </div>
      ),
    },
    ...(showClusters
      ? [
          {
            key: 'cluster',
            label: 'Cluster',
            sortable: true,
            render: (c: ChangeRow) => (
              <span className="block max-w-[12rem] truncate font-mono text-xs text-muted-foreground" title={c.cluster}>
                {c.cluster}
              </span>
            ),
          },
        ]
      : []),
    {
      key: 'number',
      label: 'Pull request',
      sortable: true,
      render: (c) =>
        c.view.url ? (
          <a href={c.view.url} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="inline-flex items-center gap-1 whitespace-nowrap text-primary hover:underline">
            {c.view.title} <ExternalLink className="h-3 w-3" />
          </a>
        ) : (
          <span className="whitespace-nowrap text-subtle">{c.number !== undefined ? c.view.title : c.approval && !isPullRequest(c.approval) ? c.approval.applyWith : c.phase === 'withdrawn' || c.phase === 'rejected' ? 'None' : 'None yet'}</span>
        ),
    },
    { key: 'total', label: 'What changes', render: (c) => <span className="block min-w-[12rem] text-muted-foreground">{c.view.total ?? 'See the details'}</span> },
    {
      key: 'createdAt',
      label: 'Created',
      sortable: true,
      render: (c) => (
        <span className="whitespace-nowrap text-muted-foreground">
          <Link to={detailPath(c)} onClick={(e) => e.stopPropagation()} className="hover:underline" title={new Date(c.createdAt).toLocaleString()} aria-label={`Details of the change of ${c.workloadName}, created ${new Date(c.createdAt).toLocaleString()}`}>
            {new Date(c.createdAt).toLocaleDateString()}
          </Link>
        </span>
      ),
    },
  ];
}

export default function Changes() {
  const navigate = useNavigate();
  const { info, signIn } = useServer();
  const pending = usePendingApprovals();
  const [selected] = useSelectedClusters();
  const [params, setParams] = useSearchParams();
  const namespace = params.get('namespace') ?? '';
  const filter = CHANGE_FILTERS.find((f) => f.value === (params.get('phase') ?? '')) ?? CHANGE_FILTERS[0];
  // Older servers refuse what they don't know.
  const filters = CHANGE_FILTERS.filter((f) => f === filter || keepsApprovals(info, signIn) || !(f.approval || f.value === 'rejected'));
  const age = CHANGE_AGES.find((a) => a.value === (params.get('days') ?? '')) ?? CHANGE_AGES[0];
  const [typed, setTyped] = useState(namespace);
  const columns = useColumns();
  const { data, error, refetch, hasNextPage, fetchNextPage, isFetchingNextPage } = useInfiniteQuery(allChangesQuery({ clusters: selected, namespace, phases: filter.phases, approval: filter.approval, since: sinceDay(age.value) }));

  const set = (key: string, value: string) =>
    setParams((now) => {
      const next = new URLSearchParams(now);
      if (value) next.set(key, value);
      else next.delete(key);
      return next;
    });

  const rows = data?.pages.flatMap((p) => p.items).filter((c) => (filter.approval ? filter.approval.some((state) => state === c.approval?.state) : true) && (!filter.phases || filter.phases.includes('all') || filter.phases.includes(c.phase))).map(rowOf);
  const { total, phases } = data?.pages[0] ?? {};
  const filtered = !!filter.value || !!age.value || !!namespace || selected.length > 0;

  return (
    <>
      <PageHeader crumbs={[{ label: 'Changes' }]} description="What Sartor changes in Git, and what became of it" clusters="switch" />
      {!rows && !error ? (
        <PageLoading label="Loading changes" />
      ) : (
        <PageBody>
          <div className="flex flex-wrap items-center gap-3">
            <CompactSelect label="Show" value={filter.value} options={filters} onChange={(v) => set('phase', v)} />
            <CompactSelect label="Created" value={age.value} options={CHANGE_AGES} onChange={(v) => set('days', v)} />
            <form
              className="min-w-0"
              onSubmit={(e) => {
                e.preventDefault();
                set('namespace', typed.trim());
              }}
            >
              <Input aria-label="Namespace" placeholder="Namespace, then Enter" value={typed} onChange={(e) => setTyped(e.target.value)} onBlur={() => typed.trim() !== namespace && set('namespace', typed.trim())} className="h-7 w-52" />
            </form>
          </div>
          {pending > 0 && filter.value !== 'approval' && (
            <p role="status" className="rounded-lg border border-warn/30 bg-warn/10 px-5 py-2.5 text-[13px] text-warn">
              {pluralCount(pending, 'change')} {pending === 1 ? 'waits' : 'wait'} for an approval.{' '}
              <Link to="/changes?phase=approval" className="underline underline-offset-2">
                Show {pending === 1 ? 'it' : 'them'}
              </Link>
            </p>
          )}
          {!!total && (
            <p role="status" className="text-[13px] text-muted-foreground">
              {pluralCount(total, 'change')}
              {phases && (Object.keys(phases).length > 1 || filter.phases?.[0] === 'all' || !filter.phases) && `: ${phaseCounts(phases)}`}
            </p>
          )}
          {!rows ? (
            <ApiProblem error={error} what="the changes" onRetry={refetch} />
          ) : rows.length === 0 ? (
            <EmptyState icon={<GitPullRequest />} title={filtered ? 'No changes like this' : 'No changes yet'}>
              {filtered ? 'Choose other changes, another time, namespace or cluster.' : 'Changes appear here once Sartor has a recommendation that it writes to Git.'}
            </EmptyState>
          ) : (
            <DataTable data={rows} columns={columns} searchPlaceholder="Search the loaded changes..." onRowClick={(c) => navigate(detailPath(c))} />
          )}
          {rows && !!error && !isUnavailable(error) && (
            <p role="alert" className="text-xs text-warn [overflow-wrap:anywhere]">
              Could not load the latest changes: {errorMessage(error)}
            </p>
          )}
          {hasNextPage && (
            <Button variant="outline" size="sm" disabled={isFetchingNextPage} onClick={() => fetchNextPage()}>
              {isFetchingNextPage ? 'Loading…' : 'Load older changes'}
            </Button>
          )}
          {rows && <p className="text-xs text-subtle">{info?.database === 'none' ? 'Without a database only the last changes of each Tailoring are kept.' : 'Changes of the last 400 days are kept.'}</p>}
        </PageBody>
      )}
    </>
  );
}
