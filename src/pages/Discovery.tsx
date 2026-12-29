import { useQuery } from '@tanstack/react-query';
import { DiscoveryView } from '@/components/discovery/DiscoveryView';
import { apiClient, DiscoveryOffError, EndpointUnavailableError, NoDiscoveryReportError } from '@/lib/api';

/** Answers of a working server that has no report to give. */
const isExpected = (err: unknown) => err instanceof EndpointUnavailableError || err instanceof DiscoveryOffError || err instanceof NoDiscoveryReportError;

export default function Discovery() {
  const report = useQuery({
    queryKey: ['discovery-report'],
    queryFn: () => apiClient.getDiscoveryReport(),
    refetchInterval: (query) => (query.state.error instanceof NoDiscoveryReportError ? 10000 : 60000),
    retry: (failures, err) => !isExpected(err) && failures < 1,
  });
  const tailorings = useQuery({
    queryKey: ['tailorings'],
    queryFn: () => apiClient.listTailorings(),
    refetchInterval: 30000,
  });
  return <DiscoveryView query={report} tailorings={tailorings.data} />;
}
