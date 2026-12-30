import {
  normalizeAmounts,
  normalizeFleet,
  normalizePricing,
  normalizeSavings,
  normalizeUsageSeries,
  normalizeVerifiedSavings,
  type FleetQuery,
  type FleetReport,
  type MetricsAggregation,
  type PrometheusForecast,
  type SavingsReport,
  type UsageSeries,
  type VerifiedSavingsReport,
  type WorkloadScan,
} from '../api';
import { kindSelector, type WorkloadRef } from '../paths';
import type { WorkloadFilters } from '../workloadQuery';
import { workloadRow } from './adapters';
import { unwrap, v2, type Schemas } from './client';
import type { operations } from './schema';

const PAGE = 200;
export const MAX_WORKLOADS = 10_000;

const workloadParams = (w: WorkloadRef) => ({
  path: { cluster: w.cluster, namespace: w.namespace, kind: kindSelector(w), name: w.name },
  query: { component: w.component || undefined },
});

function filterParams(f: Partial<WorkloadFilters>): NonNullable<operations['listWorkloads']['parameters']['query']> {
  return {
    cluster: f.clusters,
    namespace: f.namespaces,
    kind: f.kinds,
    direction: f.directions,
    autoscaler: f.autoscalers,
    conflicts: f.conflicts,
    included: f.included,
    search: f.search?.trim() || undefined,
  };
}

export const apiV2 = {
  getServerInfo: () => unwrap(v2.GET('/server-info')),

  listClusters: async (): Promise<Schemas['Cluster'][]> => (await unwrap(v2.GET('/clusters'))).items,

  /** All matching workloads, read page by page up to `max`. */
  listWorkloads: async (filters: Partial<WorkloadFilters> = {}, max = MAX_WORKLOADS): Promise<WorkloadScan> => {
    const query = filterParams(filters);
    // A workload that changes its place between two pages is on both.
    const items = new Map<string, Schemas['Workload']>();
    let page: Schemas['WorkloadList'];
    let pageToken: string | undefined;
    do {
      page = await unwrap(v2.GET('/workloads', { params: { query: { ...query, pageSize: PAGE, pageToken } } }));
      for (const w of page.items) items.set([w.cluster, w.namespace, w.group, w.kind, w.name, w.component].join('\0'), w);
      pageToken = page.nextPageToken;
    } while (pageToken && page.items.length > 0 && items.size < max);
    const kept = [...items.values()].slice(0, max);
    return {
      items: kept,
      rows: kept.map(workloadRow),
      total: Math.max(page.total, kept.length),
      truncated: !!pageToken,
      totals: normalizeAmounts(page.totals),
      pricing: normalizePricing(page.pricing),
    };
  },

  getWorkload: (w: WorkloadRef) => unwrap(v2.GET('/clusters/{cluster}/namespaces/{namespace}/workloads/{kind}/{name}', { params: workloadParams(w) })),

  getRecommendation: (w: WorkloadRef) =>
    unwrap(v2.GET('/clusters/{cluster}/namespaces/{namespace}/workloads/{kind}/{name}/recommendation', { params: workloadParams(w) })),

  /** The usage of a container, put together over the pods as `aggregation` says. */
  getMetrics: async (w: WorkloadRef, container: string, resource: Schemas['Resource'], window: string, aggregation: MetricsAggregation): Promise<UsageSeries> => {
    const { path, query } = workloadParams(w);
    const answer = await unwrap(
      v2.GET('/clusters/{cluster}/namespaces/{namespace}/workloads/{kind}/{name}/metrics', {
        params: { path, query: { ...query, container, resource, window, aggregation, podCount: true } },
      }),
    );
    return normalizeUsageSeries(answer);
  },

  getForecast: async (w: WorkloadRef, container: string, resource: Schemas['Resource'], window: string): Promise<PrometheusForecast> => {
    const { path, query } = workloadParams(w);
    return unwrap(
      v2.GET('/clusters/{cluster}/namespaces/{namespace}/workloads/{kind}/{name}/forecast', {
        params: { path, query: { ...query, container, resource, window, horizon: '24h', confidence: 0.95 } },
      }),
    );
  },

  /** One page of the changes of a workload, newest first. */
  listChanges: (w: WorkloadRef, pageToken?: string): Promise<Schemas['ChangeList']> =>
    unwrap(
      v2.GET('/changes', {
        params: { query: { cluster: [w.cluster], namespace: w.namespace, kind: kindSelector(w), name: w.name, component: w.component || undefined, pageSize: 20, pageToken } },
      }),
    ),

  getSavings: async (clusters: string[] = []): Promise<SavingsReport> =>
    normalizeSavings(await unwrap(v2.GET('/analytics/savings', { params: { query: { cluster: clusters } } }))),

  getVerifiedSavings: async (clusters: string[] = []): Promise<VerifiedSavingsReport> =>
    normalizeVerifiedSavings(await unwrap(v2.GET('/analytics/verified-savings', { params: { query: { cluster: clusters } } }))),

  /** Total requests, limits and usage over time. */
  getFleet: async ({ clusters, namespaces, scope, window }: FleetQuery): Promise<FleetReport> =>
    normalizeFleet(await unwrap(v2.GET('/analytics/fleet', { params: { query: { cluster: clusters, namespace: namespaces, scope, window } } }))),
};
