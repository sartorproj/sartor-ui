import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { apiClient, BadRequestError, EndpointUnavailableError } from '@/lib/api';
import {
  attentionCounts,
  clusterBreakdown,
  savingsGroups,
  workloadFacets,
  type SavingsGroupView,
  type SavingsResource,
} from '@/lib/workloadFacets';
import {
  DEFAULT_VIEW_STATE,
  EMPTY_FILTERS,
  isDefaultViewState,
  lastPageOffset,
  parseWorkloadViewState,
  serializeWorkloadViewState,
  withFilters,
  withSort,
  workloadsApiParams,
  type WorkloadFilters,
  type WorkloadViewState,
} from '@/lib/workloadQuery';
import type { SavingsMapView } from './SavingsMap';

/** URL parameters of the analytics page that are not part of the workload view. */
const PAGE_PARAMS = ['view'];
const SEARCH_DEBOUNCE_MS = 300;

const noRetryFor = (count: number, error: unknown) =>
  !(error instanceof EndpointUnavailableError || error instanceof BadRequestError) && count < 2;

interface NoticeState {
  workloadNotice?: string;
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return 'Request failed';
}

/** State, queries and derived views of the workload savings explorer; the view lives in the URL. */
export function useWorkloadExplorer() {
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const paramsKey = searchParams.toString();
  const parsed = useMemo(() => parseWorkloadViewState(new URLSearchParams(paramsKey)), [paramsKey]);
  const state = parsed.state;
  const notice = (location.state as NoticeState | null)?.workloadNotice;

  const write = useCallback(
    (next: WorkloadViewState, options: { replace?: boolean; notice?: string } = {}) => {
      const params = serializeWorkloadViewState(next);
      for (const name of PAGE_PARAMS) {
        const value = searchParams.get(name);
        if (value !== null) params.set(name, value);
      }
      setSearchParams(params, { replace: options.replace, state: options.notice ? { workloadNotice: options.notice } : null });
    },
    [searchParams, setSearchParams],
  );

  useEffect(() => {
    if (parsed.invalid.length === 0) return;
    const names = parsed.invalid.map((n) => `"${n}"`).join(', ');
    write(state, { replace: true, notice: `Ignored invalid ${parsed.invalid.length === 1 ? 'parameter' : 'parameters'} ${names} in the link.` });
  }, [parsed, state, write]);

  const dismissNotice = useCallback(() => {
    navigate({ search: location.search }, { replace: true, state: null });
  }, [navigate, location.search]);

  const apiParams = workloadsApiParams(state).toString();
  const page = useQuery({
    queryKey: ['analytics-workloads', apiParams],
    queryFn: () => apiClient.getWorkloadSavings(new URLSearchParams(apiParams)),
    placeholderData: keepPreviousData,
    refetchInterval: 60000,
    retry: noRetryFor,
  });
  const unavailable = page.error instanceof EndpointUnavailableError;

  const scan = useQuery({
    queryKey: ['analytics-workloads-scan'],
    queryFn: () => apiClient.scanWorkloadSavings(),
    refetchInterval: 120000,
    retry: noRetryFor,
    enabled: !unavailable,
  });

  const rejected = page.error instanceof BadRequestError ? page.error : undefined;
  useEffect(() => {
    if (!rejected || isDefaultViewState(state)) return;
    write(DEFAULT_VIEW_STATE, { replace: true, notice: `The server rejected this view (${rejected.message}), so all workloads are shown.` });
  }, [rejected, state, write]);

  const [draft, setDraft] = useState<{ value: string; base: string } | null>(null);
  const searchValue = draft && draft.base === state.search ? draft.value : state.search;
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const latest = useRef(state);
  useEffect(() => {
    latest.current = state;
  }, [state]);
  useEffect(() => () => clearTimeout(timer.current), []);
  const onSearch = useCallback(
    (value: string) => {
      setDraft({ value, base: latest.current.search });
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        if (value.trim() !== latest.current.search) write(withFilters(latest.current, { search: value.trim() }), { replace: latest.current.search !== '' });
      }, SEARCH_DEBOUNCE_MS);
    },
    [write],
  );

  const updateFilters = useCallback((change: Partial<WorkloadFilters>) => write(withFilters(state, change)), [state, write]);
  const resetFilters = useCallback(() => {
    clearTimeout(timer.current);
    setDraft(null);
    write(withFilters(state, EMPTY_FILTERS));
  }, [state, write]);
  const setSort = useCallback((sort: string) => write(withSort(state, sort)), [state, write]);
  const setOffset = useCallback((offset: number) => write({ ...state, offset: Math.max(0, offset) }), [state, write]);
  const setLimit = useCallback((limit: number) => write({ ...state, limit, offset: Math.floor(state.offset / limit) * limit }), [state, write]);

  const drill = useCallback(
    (group: SavingsGroupView) => {
      const change: Partial<WorkloadFilters> = {};
      if (group.cluster !== undefined && group.cluster !== '') change.clusters = [group.cluster];
      if (group.namespace !== undefined && group.namespace !== '') change.namespaces = [group.namespace];
      if (Object.keys(change).length > 0) updateFilters(change);
    },
    [updateFilters],
  );

  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const toggleExpanded = useCallback((key: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const [resource, setResource] = useState<SavingsResource>('cpu');
  const [mapView, setMapView] = useState<SavingsMapView>('treemap');

  const rows = scan.data?.rows;
  const derived = useMemo(() => {
    if (!rows) return undefined;
    const filters: WorkloadFilters = state;
    return {
      facets: workloadFacets(rows, filters),
      map: savingsGroups(rows, filters, resource),
      clusters: clusterBreakdown(rows, filters),
      attention: attentionCounts(rows, filters),
    };
    // state's filter fields are covered by paramsKey.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, paramsKey, resource]);

  const report = page.data;
  const pastEnd = !!report && report.workloads.length === 0 && report.total > 0 && state.offset > 0;

  return {
    state,
    notice,
    dismissNotice,
    page,
    report,
    unavailable,
    rejected,
    pastEnd,
    lastOffset: report ? lastPageOffset(report.total, state.limit) : 0,
    scan,
    scanError: scan.error && !(scan.error instanceof EndpointUnavailableError) ? errorMessage(scan.error) : undefined,
    derived,
    searchValue,
    onSearch,
    updateFilters,
    resetFilters,
    setSort,
    setOffset,
    setLimit,
    drill,
    expanded,
    toggleExpanded,
    resource,
    setResource,
    mapView,
    setMapView,
  };
}

export type WorkloadExplorer = ReturnType<typeof useWorkloadExplorer>;
