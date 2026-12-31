import { formatDistance } from 'date-fns';
import { Loader2, Radar, XCircle } from 'lucide-react';
import { useMemo } from 'react';
import { discoveryRows, reportWarnings } from '@/lib/discovery';
import { Banner } from '../Banner';
import { CoverageNote } from '../CoverageNote';
import { GPUSummary } from '../gpu/GPUSummary';
import { GPUTables } from '../gpu/GPUTables';
import { EmptyState, Eyebrow, PageBody, PageHeader } from '../ops';
import { discoveryReport } from '@/lib/v2/adapters';
import type { Schemas } from '@/lib/v2/client';
import { DiscoverySummary } from './DiscoverySummary';
import { DiscoveryWorkloads } from './DiscoveryWorkloads';
import { SkippedWorkloads } from './SkippedWorkloads';

const code = 'whitespace-nowrap rounded bg-muted px-1 font-mono text-foreground';

function scannedText(generatedAt: string | undefined, now: Date): string | undefined {
  const at = new Date(generatedAt ?? '');
  return Number.isNaN(at.getTime()) ? undefined : `Scanned ${formatDistance(at, now, { addSuffix: true })}`;
}

function failedText(failedAt: string | undefined, now: Date): string | undefined {
  const at = new Date(failedAt ?? '');
  return Number.isNaN(at.getTime()) ? undefined : `Failed ${formatDistance(at, now, { addSuffix: true })}`;
}

const plural = (n: number) => (n === 1 ? 'cluster' : 'clusters');

export function DiscoveryView({
  scans,
  workloads,
  skipped,
  missing,
  error,
  now = new Date(),
}: {
  scans: Schemas['ClusterDiscovery'][];
  /** The workloads of the scans that are ready; the others have none to show. */
  workloads: Schemas['DiscoveredWorkload'][];
  skipped: Schemas['SkippedWorkload'][];
  /** Why the server has no discovery, from its server info; undefined when it does. */
  missing?: string;
  /** A failed refresh; the scans and workloads then are the ones loaded before. */
  error?: unknown;
  now?: Date;
}) {
  const ready = scans.filter((s) => s.state === 'ready');
  const reports = useMemo(
    () =>
      ready.map((scan) =>
        discoveryReport(
          scan,
          workloads.filter((w) => w.cluster === scan.cluster),
          skipped.filter((s) => s.workload.cluster === scan.cluster),
        ),
      ),
    [ready, workloads, skipped],
  );
  const rows = useMemo(() => reports.flatMap((report) => discoveryRows(report)), [reports]);
  const combinedSkipped = useMemo(() => reports.flatMap((report) => report.skipped), [reports]);
  const priced = reports.length > 0 && reports.every((r) => r.totals.cost !== undefined) && new Set(reports.map((r) => r.pricing?.currency)).size <= 1;
  const currency = reports[0]?.pricing?.currency;
  const several = scans.length > 1;

  const header = (
    <PageHeader
      crumbs={[{ label: 'Discovery' }]}
      clusters="switch"
      description="What right-sizing every workload of the clusters would save, with or without a Tailoring"
      actions={
        ready.length > 0 && (
          <span className="text-subtle" title={ready.map((s) => s.generatedAt).filter(Boolean).join('\n')}>
            {ready.length === 1
              ? [`Cluster ${ready[0].cluster}`, scannedText(ready[0].generatedAt, now)].filter(Boolean).join(' · ')
              : `${ready.length} of ${scans.length} ${plural(scans.length)} scanned`}
          </span>
        )
      }
    />
  );

  if (ready.length === 0) {
    return (
      <>
        {header}
        <PageBody>
          {missing || scans.every((s) => s.state === 'off') ? (
            <EmptyState icon={<Radar />} title="Discovery is off">
              {missing && <p className="mb-1">{missing}</p>}
              <p>
                Start the Sartor server with <code className={code}>--auto-discover</code> to see what every workload of the cluster could save, with or without a Tailoring. When the Atelier sets{' '}
                <code className={code}>prometheus.clusterLabel</code> or, for ClickHouse, <code className={code}>metricsSource.clickhouse.clusterAttribute</code>, also pass this cluster&apos;s value of
                it with <code className={code}>--auto-discover-cluster</code>. The scan only reads and changes nothing.
              </p>
            </EmptyState>
          ) : scans.some((s) => s.state === 'pending') ? (
            <EmptyState icon={<Loader2 className="animate-spin" />} title="The first scan is running">
              This page shows the report as soon as it is ready. In a large cluster a scan can take up to an hour.
              {several && (
                <p className="mt-1">Waiting for: {scans.filter((s) => s.state === 'pending').map((s) => s.cluster).join(', ')}.</p>
              )}
            </EmptyState>
          ) : (
            <EmptyState icon={<XCircle className="text-bad" />} title="There is no report yet">
              {scans
                .filter((s) => s.state === 'failed')
                .map((s) => (
                  <p key={s.cluster} className="text-bad [overflow-wrap:anywhere]">
                    {several && `${s.cluster}: `}
                    {s.message ?? 'The scan failed.'}
                    {s.failedAt && ` (${failedText(s.failedAt, now)})`}
                  </p>
                ))}
              <p className="mt-1">The server tries again by itself.</p>
            </EmptyState>
          )}
        </PageBody>
      </>
    );
  }

  const waiting = scans.filter((s) => s.state !== 'ready');
  return (
    <>
      {header}
      {error != null && <Banner tone="warn">This is the last report that was loaded. Refreshing it failed: {error instanceof Error ? error.message : String(error)}</Banner>}
      {waiting.map((scan) => (
        <Banner key={scan.cluster} tone="warn">
          {scan.state === 'off' && <>Discovery is off for {scan.cluster}. Start the server with --auto-discover to scan it.</>}
          {scan.state === 'pending' && <>The first scan of {scan.cluster} is running.</>}
          {scan.state === 'failed' && (
            <>
              No report for {scan.cluster}: {scan.message ?? 'the scan failed.'}
            </>
          )}
        </Banner>
      ))}
      <PageBody>
        {reports.map((report, i) => (
          <div key={report.cluster} className="space-y-4">
            {several && (
              <div>
                <Eyebrow>
                  {report.cluster}
                  {scannedText(report.generatedAt, now) && ` · ${scannedText(report.generatedAt, now)}`}
                </Eyebrow>
              </div>
            )}
            {ready[i].failedAt && (
              <Banner tone="warn">
                The last scan of {report.cluster} {failedText(ready[i].failedAt, now)?.toLowerCase() ?? 'failed'}: {ready[i].message ?? 'unknown error.'} Showing the scan before it.
              </Banner>
            )}
            {reportWarnings(report).map((warning, j) => (
              <Banner key={j} tone="warn">
                {warning}
              </Banner>
            ))}
            <DiscoverySummary report={report} />
            <CoverageNote coverage={report.coverage} />
            {report.gpu && (
              <>
                <GPUSummary report={report.gpu} cluster={report.cluster} comparable={report.totals.cost !== undefined} />
                <GPUTables report={report.gpu} />
              </>
            )}
          </div>
        ))}
        <DiscoveryWorkloads rows={rows} priced={priced} currency={currency} linked showCluster={several} />
        <SkippedWorkloads skipped={combinedSkipped} cluster={several} />
      </PageBody>
    </>
  );
}
