import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { formatDistance, formatDistanceStrict } from 'date-fns';
import { AlertTriangle, Plus } from 'lucide-react';
import { ErrorNote } from '@/components/AnalyticsNotes';
import { AddCluster, ClusterAttention } from '@/components/ClusterAttention';
import { DataTable, type TableColumn } from '@/components/DataTable';
import { FirstStart } from '@/components/FirstStart';
import { Page } from '@/components/Page';
import { Pill } from '@/components/ops';
import { PricingNote } from '@/components/PricingNote';
import { Loading, State } from '@/components/State';
import { Button } from '@/components/ui/button';
import { acceptsAgents, mayAddClusters } from '@/lib/access';
import { agentState } from '@/lib/agent';
import { clusterViews, type ClusterView } from '@/lib/clusters';
import { changeTone, DASH, formatCompactAmount, formatCount, pluralCount, TONE_TEXT } from '@/lib/format';
import { withClusters } from '@/lib/paths';
import { formatMoney } from '@/lib/pricing';
import { useServer } from '@/lib/server';
import { cn } from '@/lib/utils';
import { clustersQuery, savingsQuery, workloadsQuery } from '@/lib/v2/queries';

const ago = (date: Date, now: number) => formatDistance(date, now, { addSuffix: true });

function Saving({ value, unit }: { value: number | undefined; unit: string }) {
  if (value === undefined) return <span className="text-subtle">{DASH}</span>;
  return (
    <span className={cn('whitespace-nowrap font-mono tabular-nums', TONE_TEXT[changeTone(-value)])}>
      {formatCompactAmount(value)} {unit}
    </span>
  );
}

function StatusCell({ cluster: c, now }: { cluster: ClusterView; now: number }) {
  const state = c.agent && agentState(c.agent);
  return (
    <div className="flex flex-col items-start gap-1">
      {state && (
        <Pill tone={state.tone} title={state.hint}>
          {state.label}
        </Pill>
      )}
      {c.lateSince && (
        <Pill tone="bad" title={`The next analysis was due on ${c.lateSince.toLocaleString()}`}>
          <AlertTriangle /> Analysis overdue by {formatDistanceStrict(c.lateSince, now)}
        </Pill>
      )}
      {c.failing > 0 && (
        <Pill tone="warn">
          <AlertTriangle /> {pluralCount(c.failing, 'workload')} not analyzed
        </Pill>
      )}
      {c.agent && c.agent.problems.length > 0 && c.agent.state !== 'tooOld' && (
        <Pill tone="warn" title={c.agent.problems.map((p) => p.message).join('\n')}>
          <AlertTriangle /> {pluralCount(c.agent.problems.length, 'notice')}
        </Pill>
      )}
      {!state && !c.problem && (c.lastAnalysis ? <Pill tone="good">Analyzed</Pill> : <Pill>Not analyzed yet</Pill>)}
    </div>
  );
}

/** What the table sorts by. */
interface ClusterRow extends ClusterView {
  order: number;
  cpu?: number;
  memory?: number;
  perMonth?: number;
  analyzedAt?: number;
  version?: string;
  seenAt?: number;
  metricsSource?: string;
}

export default function Clusters() {
  const navigate = useNavigate();
  const { info, agentsUnavailable } = useServer();
  const canGrow = acceptsAgents(info) && !agentsUnavailable;
  const mayAdd = canGrow && mayAddClusters(info);
  const clusters = useQuery(clustersQuery());
  const savings = useQuery(savingsQuery());
  const { data: scan, error: scanError, refetch: refetchScan, dataUpdatedAt } = useQuery(workloadsQuery());
  const pricing = savings.data?.pricing ?? scan?.pricing;
  const now = Math.max(dataUpdatedAt, clusters.dataUpdatedAt);
  const rows = useMemo(
    () =>
      clusterViews(clusters.data?.items ?? [], scan, now, savings.data).map(
        (c, order): ClusterRow => ({
          ...c,
          order,
          cpu: c.totals?.cpu.netCores,
          memory: c.totals?.memory.netGiB,
          perMonth: c.totals?.cost?.netPerMonth,
          analyzedAt: c.lastAnalysis?.getTime(),
          version: c.agent?.version,
          seenAt: c.agent?.lastSeenAt ? Date.parse(c.agent.lastSeenAt) : undefined,
          metricsSource: c.agent?.metrics?.source,
        }),
      ),
    [clusters.data, scan, savings.data, now],
  );
  const problems = rows.filter((c) => c.problem).length;
  const right = 'text-right [&>div]:justify-end';

  const columns: TableColumn<ClusterRow>[] = [
    {
      key: 'name',
      label: 'Cluster',
      sortable: true,
      render: (c) => (
        <div className="flex min-w-0 items-center gap-2">
          <span className="max-w-[16rem] truncate font-medium" title={c.name}>
            {c.name}
          </span>
          {c.own && <Pill title="Sartor runs in this cluster">Sartor</Pill>}
        </div>
      ),
    },
    { key: 'order', label: 'Status', sortable: true, render: (c) => <StatusCell cluster={c} now={now} /> },
    ...(rows.some((c) => c.agent)
      ? [
          {
            key: 'version',
            label: 'Agent',
            sortable: true,
            render: (c: ClusterRow) => (
              <div className="flex flex-col items-start gap-1">
                <span className="whitespace-nowrap font-mono" title={c.agent?.kubernetesVersion && `Kubernetes ${c.agent.kubernetesVersion}`}>
                  {c.version ?? DASH}
                </span>
                {c.agent?.updateAvailable && c.agent.state !== 'tooOld' && (
                  <Pill tone="info" title={`The agent is older than the server${c.agent.minimumVersion ? `, which accepts ${c.agent.minimumVersion} and newer` : ''}.`}>
                    Update available
                  </Pill>
                )}
              </div>
            ),
          },
          {
            key: 'seenAt',
            label: 'Last contact',
            sortable: true,
            render: (c: ClusterRow) => (
              <span className="whitespace-nowrap text-muted-foreground" title={c.seenAt === undefined ? undefined : new Date(c.seenAt).toLocaleString()}>
                {c.seenAt === undefined ? DASH : c.agent?.state === 'connected' ? 'Now' : ago(new Date(c.seenAt), now)}
              </span>
            ),
          },
          ...(rows.some((c) => c.agent?.metrics)
            ? [
                {
                  key: 'metricsSource',
                  label: 'Metrics',
                  sortable: true,
                  render: (c: ClusterRow) => {
                    const m = c.agent?.metrics;
                    if (!m) return <span className="text-subtle">{DASH}</span>;
                    const checked = m.checkedAt ? new Date(m.checkedAt) : undefined;
                    return (
                      <div className="flex flex-col items-start gap-0.5 text-xs">
                        <span className="whitespace-nowrap" title={m.label ? `Cluster label: ${m.label}` : undefined}>
                          {m.source === 'agent' ? 'Agent' : 'Central'}
                          {m.label && m.label !== c.name ? <span className="text-subtle"> ({m.label})</span> : null}
                        </span>
                        {checked && (
                          <span className="whitespace-nowrap text-subtle" title={`Last checked on ${checked.toLocaleString()}`}>
                            Checked {ago(checked, now)}
                          </span>
                        )}
                        {m.error && (
                          <Pill tone="warn" title={m.error}>
                            <AlertTriangle /> Metrics error
                          </Pill>
                        )}
                      </div>
                    );
                  },
                },
              ]
            : []),
        ]
      : []),
    { key: 'workloads', label: 'Workloads', sortable: true, className: right, render: (c) => <span className="font-mono tabular-nums">{formatCount(c.workloads)}</span> },
    {
      key: 'cpu',
      label: 'Savings',
      sortable: true,
      className: right,
      render: (c) => (
        <div className="flex flex-col items-end">
          <Saving value={c.cpu} unit="cores" />
          <Saving value={c.memory} unit="GiB" />
        </div>
      ),
    },
    ...(rows.some((c) => c.perMonth !== undefined)
      ? [
          {
            key: 'perMonth',
            label: 'Savings / month',
            sortable: true,
            className: right,
            render: (c: ClusterRow) => (
              <span className={cn('whitespace-nowrap font-mono tabular-nums', TONE_TEXT[changeTone(c.perMonth && -c.perMonth)])}>{formatMoney(c.perMonth, pricing?.currency)}</span>
            ),
          },
        ]
      : []),
    { key: 'openPRs', label: 'Open PRs', sortable: true, className: right, render: (c) => <span className="font-mono tabular-nums">{formatCount(c.openPRs)}</span> },
    {
      key: 'analyzedAt',
      label: 'Last analysis',
      sortable: true,
      render: (c) => (
        <span className="whitespace-nowrap text-muted-foreground" title={c.lastAnalysis?.toLocaleString()}>
          {c.lastAnalysis ? ago(c.lastAnalysis, now) : 'Never'}
        </span>
      ),
    },
  ];

  const freshInstall = rows.length > 0 && rows.every((c) => c.workloads === 0);
  const sentence = !clusters.data
    ? undefined
    : rows.length === 0
      ? 'No clusters yet.'
      : problems > 0
        ? `${pluralCount(rows.length, 'cluster')}, ${pluralCount(problems, 'cluster')} with problems.`
        : freshInstall
          ? `${pluralCount(rows.length, 'cluster')}, waiting for the first workloads.`
          : `${pluralCount(rows.length, 'cluster')}, all healthy.`;

  return (
    <Page
      title="Clusters"
      sentence={sentence}
      actions={
        mayAdd && (
          <Button asChild size="sm">
            <Link to="/new-cluster">
              <Plus /> Add a cluster
            </Link>
          </Button>
        )
      }
    >
      {!clusters.data && !clusters.error ? (
        <Loading what="the clusters" />
      ) : !clusters.data ? (
        <ErrorNote error={clusters.error} onRetry={clusters.refetch} what="the clusters" />
      ) : rows.length === 0 ? (
        <>
          <State kind="empty" title="No clusters yet">
            A cluster shows up here once one of its workloads has a Tailoring or a policy.
          </State>
          <FirstStart />
        </>
      ) : (
        <>
          {problems > 0 && (
            <div role="status">
              <Pill tone="warn">
                <AlertTriangle /> {pluralCount(problems, 'cluster')} with problems
              </Pill>
            </div>
          )}
          {!scan && scanError && <ErrorNote error={scanError} onRetry={refetchScan} what="the workloads" />}
          <DataTable
            data={rows}
            columns={columns}
            searchPlaceholder="Search clusters..."
            defaultSort={{ key: 'order', direction: 'asc' }}
            onRowClick={(c) => navigate(withClusters('/', [c.name]))}
          />
          {freshInstall && <FirstStart />}
          {scan?.truncated && !savings.data && <p className="text-xs text-subtle">Savings only cover the first {formatCount(scan.items.length)} of {formatCount(scan.total)} workloads.</p>}
          <ClusterAttention clusters={rows} now={now} />
          {canGrow && !mayAdd && <AddCluster />}
          <PricingNote pricing={pricing} />
        </>
      )}
    </Page>
  );
}
