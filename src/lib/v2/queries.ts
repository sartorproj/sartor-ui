import { infiniteQueryOptions, queryOptions, skipToken } from '@tanstack/react-query';
import type { WorkloadRef } from '../paths';
import type { WorkloadFilters } from '../workloadQuery';
import { apiV2 } from './api';
import { retryUnlessFinal } from './client';

const REFRESH_MS = 30_000;
/** Reading all workloads takes one request for every 200, so many of them are read less often. */
const REFRESH_MS_PER_WORKLOAD = 100;

/** All workloads, shared by the pages. */
export const workloadsQuery = (filters: Partial<WorkloadFilters> = {}) =>
  queryOptions({
    queryKey: ['v2', 'workloads', filters],
    queryFn: () => apiV2.listWorkloads(filters),
    refetchInterval: (query) => Math.max(REFRESH_MS, (query.state.data?.items.length ?? 0) * REFRESH_MS_PER_WORKLOAD),
    staleTime: 10_000,
    retry: retryUnlessFinal,
  });

const SERVER_MS = 60_000;
const SERVER_RETRY_MS = 10_000;

export const serverInfoQuery = () =>
  queryOptions({
    queryKey: ['v2', 'server-info'],
    queryFn: apiV2.getServerInfo,
    refetchInterval: (query) => (query.state.error ? SERVER_RETRY_MS : SERVER_MS),
    retry: false,
  });

export const clustersQuery = () =>
  queryOptions({ queryKey: ['v2', 'clusters'], queryFn: apiV2.listClusters, refetchInterval: SERVER_MS, retry: retryUnlessFinal });

export const workloadQuery = (w: WorkloadRef | undefined) =>
  queryOptions({ queryKey: ['v2', 'workload', w], queryFn: w ? () => apiV2.getWorkload(w) : skipToken, retry: retryUnlessFinal });

export const recommendationQuery = (w: WorkloadRef) =>
  queryOptions({ queryKey: ['v2', 'recommendation', w], queryFn: () => apiV2.getRecommendation(w), retry: retryUnlessFinal });

export const changesQuery = (w: WorkloadRef) =>
  infiniteQueryOptions({
    queryKey: ['v2', 'changes', w],
    queryFn: ({ pageParam }) => apiV2.listChanges(w, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextPageToken,
    retry: retryUnlessFinal,
  });
