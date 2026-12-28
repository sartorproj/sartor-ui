import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../lib/api';
import type { TailoringSummary } from '../lib/api';
import { Scissors, Pause, CheckCircle, AlertCircle, ExternalLink } from 'lucide-react';
import { DataTable, type TableColumn } from '../components/DataTable';
import { AnalysisCell, AnalysisHealthSummary } from '../components/TailoringAnalysis';
import { ConfidenceCell, SizingCell, UnderProvisionedCount } from '../components/TailoringSizing';
import { TailoringAutoscalers } from '../components/AutoscalerIndicator';
import { EmptyState, PageBody, PageHeader, PageLoading, Pill, type PillTone } from '@/components/ops';
import { displayText } from '@/lib/format';
import { listConfidence } from '@/lib/confidence';
import { provisioningBadge } from '@/lib/provisioning';

const PR_TONES: Record<string, PillTone> = { open: 'info', merged: 'good', closed: 'neutral' };

export default function Tailorings() {
  const { data: tailorings, isLoading } = useQuery<TailoringSummary[]>({
    queryKey: ['tailorings'],
    queryFn: () => apiClient.listTailorings(),
    refetchInterval: 30000,
  });

  const header = (
    <PageHeader
      crumbs={[{ label: 'Tailorings' }]}
      description="Manage resource optimization for your workloads"
      actions={tailorings && tailorings.length > 0 ? <span className="font-mono text-subtle">{tailorings.length} total</span> : undefined}
    />
  );

  if (isLoading) {
    return (
      <>
        {header}
        <PageLoading label="Loading Tailorings" />
      </>
    );
  }

  const scored = tailorings?.some((t) => listConfidence(t)) === true;

  const getStatusBadge = (tailoring: TailoringSummary) => {
    if (tailoring.paused) {
      return (
        <Pill tone="warn">
          <Pause />
          Paused
        </Pill>
      );
    }
    if (tailoring.readyCondition === 'True') {
      return (
        <Pill tone="good">
          <CheckCircle />
          Ready
        </Pill>
      );
    }
    return (
      <Pill tone="bad">
        <AlertCircle />
        Not Ready
      </Pill>
    );
  };

  return (
    <>
      {header}
      <PageBody>
      <div className="flex flex-wrap items-center gap-1.5">
        <AnalysisHealthSummary tailorings={tailorings ?? []} />
        <UnderProvisionedCount tailorings={tailorings ?? []} />
      </div>

      {tailorings && tailorings.length === 0 ? (
        <EmptyState icon={<Scissors />} title="No Tailorings Found">
          Create a Tailoring to start optimizing your workloads
        </EmptyState>
      ) : (
        <DataTable
          data={tailorings || []}
          columns={[
            {
              key: 'name',
              label: 'Name',
              sortable: true,
              render: (t) => (
                <div className="min-w-0">
                  <div className="max-w-[16rem] truncate font-medium" title={t.name}>{t.name}</div>
                  <div className="max-w-[16rem] truncate text-xs text-subtle">{t.namespace}</div>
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
            {
              key: 'targetName',
              label: 'Target',
              sortable: true,
              filterable: true,
              render: (t) => (
                <div className="min-w-0">
                  <div className="max-w-[16rem] truncate" title={t.targetName}>{t.targetName}</div>
                  <div className="text-xs text-subtle">{t.targetKind}</div>
                </div>
              ),
            },
            {
              key: 'fitProfile',
              label: 'Fit Profile',
              sortable: true,
              filterable: true,
              getFilterValue: (t) => t.fitProfile || t.intent || '',
              render: (t) => (
                <div className="max-w-[12rem] whitespace-nowrap">
                  <div className="truncate text-muted-foreground" title={t.fitProfile || t.intent || undefined}>
                    {displayText(t.fitProfile || t.intent, '-')}
                  </div>
                  {t.profileMatchesActive === false && t.recommendedStrategy && (
                    <div className="truncate text-xs text-info">suggested: {t.recommendedStrategy}</div>
                  )}
                </div>
              ),
            },
            ...(tailorings?.some((t) => t.provisioning)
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
              render: (t) => <TailoringAutoscalers summary={t} />,
            },
            {
              key: 'readyCondition',
              label: 'Status',
              sortable: true,
              render: (t) => getStatusBadge(t),
            },
            {
              key: 'prState',
              label: 'PR Status',
              sortable: true,
              filterable: true,
              filterAllLabel: 'All PR Statuses',
              render: (t) => {
                if (!t.prState) return <span className="text-subtle">-</span>;
                return <Pill tone={Object.hasOwn(PR_TONES, t.prState) ? PR_TONES[t.prState] : 'neutral'}>{displayText(t.prState)}</Pill>;
              },
            },
            {
              key: 'prNumber',
              label: 'PR #',
              sortable: true,
              render: (t) => {
                if (!t.prNumber) return <span className="text-subtle">-</span>;
                return (
                  <a
                    href={t.prUrl || '#'}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="inline-flex items-center gap-1 whitespace-nowrap font-mono text-xs text-primary hover:underline"
                  >
                    #{t.prNumber}
                    <ExternalLink className="w-3 h-3" />
                  </a>
                );
              },
            },
            {
              key: 'containerCount',
              label: 'Containers',
              sortable: true,
              className: scored ? 'hidden 2xl:table-cell' : undefined,
              render: (t) => <span className="font-mono tabular-nums">{displayText(t.containerCount)}</span>,
            },
            {
              key: 'lastAnalysis',
              label: 'Last Analysis',
              sortable: true,
              render: (t) => <AnalysisCell tailoring={t} />,
            },
          ] as TableColumn<TailoringSummary>[]}
          searchPlaceholder="Search tailorings..."
          defaultSort={{ key: 'name', direction: 'asc' }}
          onRowClick={(t) => {
            window.location.href = `/tailorings/${t.namespace}/${t.name}`;
          }}
        />
      )}
      </PageBody>
    </>
  );
}
