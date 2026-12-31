import { infiniteQueryOptions, queryOptions, skipToken } from '@tanstack/react-query';
import type { WorkloadRef } from '../paths';
import type { WorkloadFilters } from '../workloadQuery';
import { apiV2 } from './api';
import { retryUnlessFinal } from './client';

const REFRESH_MS = 30_000;
/** Reading all workloads takes one request for every 1,000, so many of them are read less often. */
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

export const savingsQuery = (clusters: string[] = []) =>
  queryOptions({ queryKey: ['v2', 'savings', clusters], queryFn: () => apiV2.getSavings(clusters), refetchInterval: SERVER_MS, retry: retryUnlessFinal });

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

const DISCOVERY_PENDING_MS = 10_000;
const REFRESH_30S_MS = 30_000;

export const discoveryQuery = (clusters: string[] = []) =>
  queryOptions({
    queryKey: ['v2', 'discovery', clusters],
    queryFn: () => apiV2.getDiscovery(clusters),
    refetchInterval: (query) => (query.state.data?.items.some((item) => item.state === 'pending') ? DISCOVERY_PENDING_MS : SERVER_MS),
    staleTime: 10_000,
    retry: retryUnlessFinal,
  });

export const discoveredWorkloadsQuery = (clusters: string[] = []) =>
  queryOptions({
    queryKey: ['v2', 'discovery-workloads', clusters],
    queryFn: () => apiV2.listDiscoveredWorkloads({ clusters }),
    refetchInterval: SERVER_MS,
    staleTime: 10_000,
    retry: retryUnlessFinal,
  });

export const skippedWorkloadsQuery = (clusters: string[] = []) =>
  queryOptions({
    queryKey: ['v2', 'discovery-skipped', clusters],
    queryFn: () => apiV2.listSkippedWorkloads(clusters),
    refetchInterval: SERVER_MS,
    staleTime: 10_000,
    retry: retryUnlessFinal,
  });

export const fitProfilesQuery = (clusters: string[] = []) =>
  queryOptions({
    queryKey: ['v2', 'fit-profiles', clusters],
    queryFn: () => apiV2.listFitProfiles(clusters),
    refetchInterval: REFRESH_30S_MS,
    retry: retryUnlessFinal,
  });

export const fitProfileQuery = (ref: { cluster: string; namespace: string; name: string } | undefined) =>
  queryOptions({
    queryKey: ['v2', 'fit-profile', ref],
    queryFn: ref ? () => apiV2.getFitProfile(ref.cluster, ref.namespace, ref.name) : skipToken,
    retry: retryUnlessFinal,
  });

export const strategiesQuery = () =>
  queryOptions({ queryKey: ['v2', 'strategies'], queryFn: apiV2.listStrategies, refetchInterval: REFRESH_30S_MS, retry: retryUnlessFinal });

export const strategyQuery = (name: string | undefined) =>
  queryOptions({
    queryKey: ['v2', 'strategy', name],
    queryFn: name ? () => apiV2.getStrategy(name) : skipToken,
    retry: retryUnlessFinal,
  });

export const costsQuery = (window: string, groupBy: 'namespace' | 'controller', namespaces: string[] = []) =>
  queryOptions({
    queryKey: ['v2', 'costs', window, groupBy, namespaces],
    queryFn: () => apiV2.getCosts(window, groupBy, namespaces),
    refetchInterval: SERVER_MS,
    retry: retryUnlessFinal,
  });

export const currentCostsQuery = () =>
  queryOptions({
    queryKey: ['v2', 'costs-current'],
    queryFn: apiV2.getCurrentCosts,
    refetchInterval: REFRESH_30S_MS,
    retry: retryUnlessFinal,
  });

export const settingsQuery = () =>
  queryOptions({ queryKey: ['v2', 'settings'], queryFn: apiV2.getSettings, refetchInterval: REFRESH_30S_MS, retry: retryUnlessFinal });
