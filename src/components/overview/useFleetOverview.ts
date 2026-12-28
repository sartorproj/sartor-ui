import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { apiClient, BadRequestError, EndpointUnavailableError, type FleetQuery, type FleetReport } from '@/lib/api';
import { fleetFilterOptions, fleetQueryFor, fleetRefetchInterval, keepLoadedSteps, parseFleetView, serializeFleetView, type FleetViewState } from '@/lib/fleet';

const noRetryFor = (count: number, error: unknown) =>
  !(error instanceof EndpointUnavailableError || error instanceof BadRequestError) && count < 2;

function useFleetReport(query: FleetQuery, enabled = true) {
  return useQuery({
    queryKey: ['analytics-fleet', query],
    queryFn: () => apiClient.getFleet(query),
    enabled,
    refetchInterval: (q) => fleetRefetchInterval(q.state.data, q.state.dataUpdateCount),
    structuralSharing: (previous, next) => keepLoadedSteps(previous as FleetReport | undefined, next as FleetReport),
    retry: noRetryFor,
  });
}

/** State and queries of the overview's fleet section; the view lives in the URL. */
export function useFleetOverview() {
  const [searchParams, setSearchParams] = useSearchParams();
  const paramsKey = searchParams.toString();
  const view = useMemo(() => parseFleetView(new URLSearchParams(paramsKey)), [paramsKey]);

  const primary = useFleetReport(fleetQueryFor(view));
  const noTailorings =
    view.scope === undefined && view.clusters.length + view.namespaces.length === 0 && primary.data?.supported === true && primary.data.workloads === 0;
  const fallback = useFleetReport(fleetQueryFor(view, 'all'), noTailorings);
  const fleet = noTailorings ? fallback : primary;
  const unavailable = primary.error instanceof EndpointUnavailableError;

  const scan = useQuery({
    queryKey: ['analytics-workloads-scan'],
    queryFn: () => apiClient.scanWorkloadSavings(),
    refetchInterval: 120000,
    retry: noRetryFor,
  });
  const rows = scan.data?.rows;
  const options = useMemo(() => fleetFilterOptions(rows ?? [], view), [rows, view]);

  const update = useCallback(
    (change: Partial<FleetViewState>) => setSearchParams(serializeFleetView({ ...view, ...change }), { replace: true }),
    [view, setSearchParams],
  );

  return {
    view,
    scope: noTailorings ? ('all' as const) : (view.scope ?? 'managed'),
    workloads: primary.data?.workloads,
    noTailorings,
    fleet,
    unavailable,
    scan,
    options,
    update,
  };
}

export type FleetOverviewState = ReturnType<typeof useFleetOverview>;
