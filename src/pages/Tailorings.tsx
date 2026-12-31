import { useMemo } from 'react';
import { useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import type { TailoringSummary } from '../lib/api';
import { Scissors, ExternalLink } from 'lucide-react';
import { DataTable, type TableColumn } from '../components/DataTable';
import { ComingWorkloads } from '../components/ComingWorkloads';
import { AnalysisCell, AnalysisHealthSummary } from '../components/TailoringAnalysis';
import { ConfidenceCell, SizingCell, UnderProvisionedCount } from '../components/TailoringSizing';
import { TailoringStatusCell } from '../components/TailoringStatusCell';
import { GitOpsCell } from '../components/GitOps';
import { TailoringAutoscalers } from '../components/AutoscalerIndicator';
import { EmptyState, PageBody, PageHeader, PageLoading, Pill, type PillTone } from '@/components/ops';
import { webUrl } from '@/lib/changeHistory';
import { withClusters } from '@/lib/paths';
import { inClusters, useSelectedClusters, useServer } from '@/lib/server';
import { workloadSummary } from '@/lib/v2/adapters';
import { workloadsQuery } from '@/lib/v2/queries';
import { ErrorNote } from '@/components/AnalyticsNotes';
import { displayText, formatCount, pluralCount } from '@/lib/format';
import { gitOpsText, gitOpsTools, gitOpsView, summaryChangeLabel } from '@/lib/gitops';
import { listConfidence } from '@/lib/confidence';
import { provisioningBadge } from '@/lib/provisioning';
import { CONVERTIBLE_LABEL } from '@/lib/scalingTargets';

const PR_TONES: Record<string, PillTone> = { open: 'info', merged: 'good', closed: 'neutral' };

/** The fields the table sorts by and searches in; the API has no such text. */
interface TailoringRow extends TailoringSummary {
  change: string;
  deployedBy: string;
}

const tailoringRow = (t: TailoringSummary): TailoringRow => ({
  ...t,
  change: [t.prState, t.prNumber && summaryChangeLabel(t)].filter(Boolean).join(' '),
  deployedBy: gitOpsText(gitOpsView(t.gitOps)),
});

/** The last pull or merge request: its state, and its number as a link. */
function ChangeCell({ tailoring: t }: { tailoring: TailoringSummary }) {
  if (!t.prState && !t.prNumber) return <span className="text-subtle">-</span>;
  const url = webUrl(t.prUrl);
  const label = summaryChangeLabel(t);
  return (
    <div className="flex flex-col items-start gap-1">
      {t.prState && <Pill tone={Object.hasOwn(PR_TONES, t.prState) ? PR_TONES[t.prState] : 'neutral'}>{displayText(t.prState)}</Pill>}
      {!!t.prNumber &&
        (url ? (
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="inline-flex items-center gap-1 whitespace-nowrap font-mono text-xs text-primary hover:underline"
          >
            {label}
            <ExternalLink className="w-3 h-3" />
          </a>
        ) : (
          <span className="whitespace-nowrap font-mono text-xs text-muted-foreground">{label}</span>
        ))}
    </div>
  );
}

const strategyText = (t: TailoringSummary) => (t.strategy ? `${t.strategy} strategy` : '');

export default function Tailorings() {
  const navigate = useNavigate();
  const { showClusters } = useServer();
  const [selected] = useSelectedClusters();
  const { data: scan, isLoading, error, refetch } = useQuery(workloadsQuery());
  const tailorings = useMemo(() => scan?.items.filter((w) => inClusters(selected, w.cluster)).map(workloadSummary), [scan, selected]);

  const header = (
    <PageHeader
      crumbs={[{ label: 'Workloads' }]}
      clusters="switch"
      description="Manage resource optimization for your workloads"
      actions={tailorings && tailorings.length > 0 ? <span className="font-mono text-subtle">{tailorings.length} total</span> : undefined}
    />
  );

  if (isLoading) {
    return (
      <>
        {header}
        <PageLoading label="Loading the workloads" />
      </>
    );
  }

  if (!tailorings) {
    return (
      <>
        {header}
        <PageBody>
          <ErrorNote error={error} onRetry={refetch} what="the workloads" />
        </PageBody>
      </>
    );
  }

  const scored = tailorings.some((t) => listConfidence(t)) === true;
  const gitOpsKnown = tailorings.some((t) => gitOpsView(t.gitOps)) === true;

  return (
    <>
      {header}
      <PageBody>
      <ComingWorkloads />
      <div className="flex flex-wrap items-center gap-1.5">
        <AnalysisHealthSummary tailorings={tailorings} />
        {scan?.truncated && <Pill tone="warn">First {formatCount(scan.items.length)} of {formatCount(scan.total)} workloads</Pill>}
        <UnderProvisionedCount tailorings={tailorings} />
      </div>

      {tailorings.length === 0 ? (
        <EmptyState icon={<Scissors />} title="No workloads yet">
          {selected.length > 0 ? `There are none in ${selected.join(', ')}` : 'Create a Tailoring or a policy to start optimizing your workloads'}
        </EmptyState>
      ) : (
        <DataTable
          data={(tailorings).map(tailoringRow)}
          columns={[
            {
              key: 'name',
              label: 'Name',
              sortable: true,
              render: (t) => (
                <div className="min-w-0">
                  <div className="max-w-[16rem] truncate font-medium" title={t.name}>{t.name}</div>
                  <div className="max-w-[16rem] truncate text-xs text-subtle">{t.namespace}</div>
                  {!!t.otherTailorings?.length && (
                    <div className="max-w-[16rem] truncate text-xs text-warn" title={t.otherTailorings.map((o) => `${o.namespace}/${o.name}`).join('\n')}>
                      {pluralCount(t.otherTailorings.length, 'other Tailoring')} for the same workload
                    </div>
                  )}
                </div>
              ),
            },
            {
              key: 'namespace',
              label: 'Namespace',
              sortable: true,
              filterable: true,
              className: 'hidden 2xl:table-cell',
              render: (t) => (
                <span className="block max-w-[12rem] truncate whitespace-nowrap font-mono text-xs text-muted-foreground" title={t.namespace}>
                  {t.namespace}
                </span>
              ),
            },
            ...(showClusters
              ? [
                  {
                    key: 'cluster',
                    label: 'Cluster',
                    sortable: true,
                    render: (t: TailoringSummary) => (
                      <span className="block max-w-[12rem] truncate whitespace-nowrap font-mono text-xs text-muted-foreground" title={t.cluster}>
                        {t.cluster}
                      </span>
                    ),
                  },
                ]
              : []),
            {
              key: 'targetName',
              label: 'Target',
              sortable: true,
              filterable: true,
              render: (t) => (
                <div className="min-w-0">
                  <div className="max-w-[16rem] truncate" title={t.targetName}>{t.targetName}</div>
                  <div className="max-w-[16rem] truncate text-xs text-subtle">
                    {[t.targetKind, t.targetComponent, t.targetNamespace !== t.namespace && t.targetNamespace].filter(Boolean).join(' · ')}
                  </div>
                </div>
              ),
            },
            ...(tailorings.some((t) => t.managedBy === 'Policy')
              ? [
                  {
                    key: 'managedBy',
                    label: 'Managed by',
                    sortable: true,
                    filterable: true,
                    filterAllLabel: 'Managed by all',
                    getFilterValue: (t: TailoringSummary) => t.managedBy ?? '',
                    render: (t: TailoringSummary) => <span className="text-muted-foreground">{t.managedBy}</span>,
                  },
                ]
              : []),
            {
              key: 'fitProfile',
              label: 'Fit Profile',
              sortable: true,
              filterable: true,
              getFilterValue: (t) => t.fitProfile || t.intent || strategyText(t),
              render: (t) => (
                <div className="max-w-[12rem] whitespace-nowrap">
                  <div className="truncate text-muted-foreground" title={t.fitProfile || t.intent || strategyText(t) || undefined}>
                    {displayText(t.fitProfile || t.intent || strategyText(t), '-')}
                  </div>
                  {t.profileMatchesActive === false && t.recommendedStrategy && (
                    <div className="truncate text-xs text-info">suggested: {t.recommendedStrategy}</div>
                  )}
                </div>
              ),
            },
            ...(tailorings.some((t) => t.provisioning)
              ? [
                  {
                    key: 'provisioning',
                    label: 'Sizing',
                    filterable: true,
                    filterAllLabel: 'All Sizing',
                    getFilterValue: (t: TailoringSummary) => provisioningBadge(t.provisioning)?.label ?? '',
                    render: (t: TailoringSummary) => <SizingCell tailoring={t} />,
                  },
                ]
              : []),
            ...(scored
              ? [
                  {
                    key: 'confidenceScore',
                    label: 'Confidence',
                    sortable: true,
                    filterable: true,
                    filterAllLabel: 'All Confidence',
                    getFilterValue: (t: TailoringSummary) => listConfidence(t)?.label ?? '',
                    render: (t: TailoringSummary) => <ConfidenceCell tailoring={t} />,
                  },
                ]
              : []),
            {
              key: 'autoscalers',
              label: 'Autoscalers',
              filterable: tailorings.some((t) => t.convertible),
              filterAllLabel: 'All Autoscalers',
              getFilterValue: (t) => (t.convertible ? CONVERTIBLE_LABEL : ''),
              render: (t) => <TailoringAutoscalers summary={t} />,
            },
            {
              key: 'readyCondition',
              label: 'Status',
              sortable: true,
              render: (t) => <TailoringStatusCell tailoring={t} />,
            },
            {
              key: 'change',
              label: 'Change',
              sortable: true,
              filterable: true,
              getFilterValue: (t) => t.prState ?? '',
              render: (t) => <ChangeCell tailoring={t} />,
            },
            ...(gitOpsKnown
              ? [
                  {
                    key: 'deployedBy',
                    label: 'Deployed By',
                    sortable: true,
                    filterable: true,
                    filterAllLabel: 'All GitOps Tools',
                    getFilterValue: (t: TailoringSummary) => gitOpsTools(gitOpsView(t.gitOps)),
                    render: (t: TailoringSummary) => <GitOpsCell view={gitOpsView(t.gitOps)} />,
                  },
                ]
              : []),
            {
              key: 'containerCount',
              label: 'Containers',
              sortable: true,
              className: scored || gitOpsKnown ? 'hidden 2xl:table-cell' : undefined,
              render: (t) => <span className="font-mono tabular-nums">{displayText(t.containerCount)}</span>,
            },
            {
              key: 'lastAnalysis',
              label: 'Last Analysis',
              sortable: true,
              render: (t) => <AnalysisCell tailoring={t} />,
            },
          ] as TableColumn<TailoringRow>[]}
          searchPlaceholder="Search workloads..."
          defaultSort={{ key: 'name', direction: 'asc' }}
          onRowClick={(t) => {
            if (t.path) navigate(withClusters(t.path, selected));
          }}
        />
      )}
      </PageBody>
    </>
  );
}
