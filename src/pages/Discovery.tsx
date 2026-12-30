import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { DiscoveryView } from '@/components/discovery/DiscoveryView';
import { apiClient, DiscoveryOffError, EndpointUnavailableError, NoDiscoveryReportError } from '@/lib/api';
import { useServer } from '@/lib/server';
import { workloadSummary } from '@/lib/v2/adapters';
import { workloadsQuery } from '@/lib/v2/queries';

/** Answers of a working server that has no report to give. */
const isExpected = (err: unknown) => err instanceof EndpointUnavailableError || err instanceof DiscoveryOffError || err instanceof NoDiscoveryReportError;

export default function Discovery() {
  const report = useQuery({
    queryKey: ['discovery-report'],
    queryFn: () => apiClient.getDiscoveryReport(),
    refetchInterval: (query) => (query.state.error instanceof NoDiscoveryReportError ? 10000 : 60000),
    retry: (failures, err) => !isExpected(err) && failures < 1,
  });
  const { info } = useServer();
  const { data: scan } = useQuery(workloadsQuery());
  const tailorings = useMemo(() => scan?.items.filter((w) => w.cluster === info?.cluster).map(workloadSummary), [scan, info]);
  return <DiscoveryView query={report} tailorings={tailorings} />;
}
