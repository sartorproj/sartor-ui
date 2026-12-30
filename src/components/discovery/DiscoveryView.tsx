import { formatDistance } from 'date-fns';
import { Loader2, Radar, XCircle } from 'lucide-react';
import { useMemo } from 'react';
import type { QueryView } from '@/lib/analytics';
import { DiscoveryOffError, EndpointUnavailableError, NoDiscoveryReportError, type DiscoveryReport, type TailoringSummary } from '@/lib/api';
import { discoveryRows, reportWarnings } from '@/lib/discovery';
import { Banner } from '../analytics/WorkloadExplorer';
import { ErrorNote } from '../AnalyticsNotes';
import { GPUSummary } from '../gpu/GPUSummary';
import { GPUTables } from '../gpu/GPUTables';
import { EmptyState, PageBody, PageHeader, PageLoading } from '../ops';
import { DiscoverySummary } from './DiscoverySummary';
import { DiscoveryWorkloads } from './DiscoveryWorkloads';
import { SkippedWorkloads } from './SkippedWorkloads';

const code = 'whitespace-nowrap rounded bg-muted px-1 font-mono text-foreground';

function NoReport({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  if (error instanceof EndpointUnavailableError) {
    return (
      <EmptyState icon={<Radar />} title="This Sartor server has no discovery">
        A newer version can scan every workload of the cluster, with or without a Tailoring, when it runs with <code className={code}>--auto-discover</code>.
      </EmptyState>
    );
  }
  if (error instanceof DiscoveryOffError) {
    return (
      <EmptyState icon={<Radar />} title="Discovery is off">
        Start the Sartor server with <code className={code}>--auto-discover</code> to see what every workload of the cluster could save, with or without a Tailoring. When the Atelier sets <code className={code}>prometheus.clusterLabel</code> or, for ClickHouse, <code className={code}>metricsSource.clickhouse.clusterAttribute</code>, also pass this cluster&apos;s value of it with{' '}
        <code className={code}>--auto-discover-cluster</code>. The scan only reads and changes nothing.
      </EmptyState>
    );
  }
  if (error instanceof NoDiscoveryReportError) {
    return error.scanning ? (
      <EmptyState icon={<Loader2 className="animate-spin" />} title="The first scan is running">
        This page shows the report as soon as it is ready. In a large cluster a scan can take up to an hour.
      </EmptyState>
    ) : (
      <EmptyState icon={<XCircle className="text-bad" />} title="There is no report yet">
        <p className="text-bad [overflow-wrap:anywhere]">{error.message}</p>
        <p className="mt-1">The server tries again by itself.</p>
      </EmptyState>
    );
  }
  return <ErrorNote error={error} onRetry={onRetry} what="the discovery report" />;
}

function scannedText(generatedAt: string | undefined, now: Date): string | undefined {
  const at = new Date(generatedAt ?? '');
  return Number.isNaN(at.getTime()) ? undefined : `Scanned ${formatDistance(at, now, { addSuffix: true })}`;
}

export function DiscoveryView({ query, tailorings, now = new Date() }: { query: QueryView<DiscoveryReport>; /** undefined while they are not known. */ tailorings?: TailoringSummary[]; now?: Date }) {
  const { data: report, error } = query;
  const rows = useMemo(() => (report ? discoveryRows(report, tailorings) : []), [report, tailorings]);
  const header = (
    <PageHeader
      crumbs={[{ label: 'Discovery' }]}
      description="What right-sizing every workload of the cluster would save, with or without a Tailoring"
      actions={
        report && (
          <span className="text-subtle" title={report.generatedAt}>
            {[report.cluster && `Cluster ${report.cluster}`, scannedText(report.generatedAt, now)].filter(Boolean).join(' · ')}
          </span>
        )
      }
    />
  );
  if (!report) {
    return (
      <>
        {header}
        {error ? (
          <PageBody>
            <NoReport error={error} onRetry={query.refetch} />
          </PageBody>
        ) : (
          <PageLoading label="Loading the discovery report" />
        )}
      </>
    );
  }
  return (
    <>
      {header}
      {error != null && <Banner tone="warn">This is the last report that was loaded. Refreshing it failed: {error instanceof Error ? error.message : String(error)}</Banner>}
      {reportWarnings(report).map((warning, i) => (
        <Banner key={i} tone="warn">
          {warning}
        </Banner>
      ))}
      <PageBody>
        <DiscoverySummary report={report} />
        {report.gpu && (
          <>
            <GPUSummary report={report.gpu} cluster={report.cluster} comparable={report.totals.cost !== undefined} />
            <GPUTables report={report.gpu} />
          </>
        )}
        <DiscoveryWorkloads rows={rows} priced={report.totals.cost !== undefined} currency={report.pricing?.currency} linked={tailorings !== undefined} />
        <SkippedWorkloads skipped={report.skipped} />
      </PageBody>
    </>
  );
}
