import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Radar } from 'lucide-react';
import { ErrorNote } from '@/components/AnalyticsNotes';
import { DiscoveryView } from '@/components/discovery/DiscoveryView';
import { EmptyState, PageBody, PageHeader, PageLoading } from '@/components/ops';
import { EndpointUnavailableError } from '@/lib/api';
import { useSelectedClusters, useServer } from '@/lib/server';
import { discoveredWorkloadsQuery, discoveryQuery, skippedWorkloadsQuery } from '@/lib/v2/queries';

export default function Discovery() {
  const [selected] = useSelectedClusters();
  const { info } = useServer();
  const missing = info?.missing.find((f) => f.feature === 'discovery')?.reason;
  const scansQ = useQuery(discoveryQuery(selected));
  const readyClusters = useMemo(() => scansQ.data?.items.filter((s) => s.state === 'ready').map((s) => s.cluster) ?? [], [scansQ.data]);
  const workloadsQ = useQuery({ ...discoveredWorkloadsQuery(readyClusters), enabled: readyClusters.length > 0 });
  const skippedQ = useQuery({ ...skippedWorkloadsQuery(readyClusters), enabled: readyClusters.length > 0 });

  const header = (
    <PageHeader
      crumbs={[{ label: 'Discovery' }]}
      clusters="switch"
      description="What right-sizing every workload of the clusters would save, with or without a Tailoring"
    />
  );

  if (!scansQ.data) {
    return (
      <>
        {header}
        <PageBody>
          {scansQ.error ? (
            scansQ.error instanceof EndpointUnavailableError ? (
              <EmptyState icon={<Radar />} title="This Sartor server has no discovery">
                A newer version can scan every workload of the clusters, with or without a Tailoring, when it runs with <code>--auto-discover</code>.
              </EmptyState>
            ) : (
              <ErrorNote error={scansQ.error} onRetry={scansQ.refetch} what="the scans" />
            )
          ) : (
            <PageLoading label="Loading the discovery report" />
          )}
        </PageBody>
      </>
    );
  }

  if (readyClusters.length > 0 && workloadsQ.error && !workloadsQ.data) {
    return (
      <>
        {header}
        <PageBody>
          <ErrorNote error={workloadsQ.error} onRetry={() => void workloadsQ.refetch()} what="the discovered workloads" />
        </PageBody>
      </>
    );
  }

  return (
    <DiscoveryView
      scans={scansQ.data.items}
      workloads={workloadsQ.data?.items ?? []}
      skipped={skippedQ.data?.items ?? []}
      missing={missing}
      error={scansQ.error ?? workloadsQ.error ?? skippedQ.error}
    />
  );
}
