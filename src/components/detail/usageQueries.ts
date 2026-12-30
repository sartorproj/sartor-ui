import { apiClient, type MetricsAggregation, type TailoringMetricsTarget } from '@/lib/api';
import type { Resource } from '@/lib/resourceUnits';

/** The analysis window; the summary warnings and the default chart share these queries. */
export const DEFAULT_USAGE_WINDOW = '168h';

export const USAGE_WINDOWS = [
  { value: '6h', label: '6 hours' },
  { value: '24h', label: '24 hours' },
  { value: '168h', label: '7 days' },
  { value: '336h', label: '14 days' },
] as const;

export function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return 'Request failed';
}

export function usageQueryOptions(
  target: TailoringMetricsTarget,
  container: string,
  resource: Resource,
  aggregation: MetricsAggregation,
  window: string = DEFAULT_USAGE_WINDOW,
) {
  return {
    queryKey: ['prometheus-usage', target.namespace, target.name, target.cluster, target.kind, target.component, container, resource, aggregation, window],
    queryFn: () => apiClient.getPrometheusMetrics(target.namespace, target.name, container, resource, window, target, aggregation),
    staleTime: 60_000,
    refetchInterval: 120_000,
    retry: 1,
  } as const;
}
