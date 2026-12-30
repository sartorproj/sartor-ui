import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import type { FleetQuery, FleetReport } from '@/lib/api';
import { fleetNamespaces, fleetQueryFor, fleetRefetchInterval, keepLoadedSteps, parseFleetView, serializeFleetView, type FleetViewState } from '@/lib/fleet';
import { apiV2 } from '@/lib/v2/api';
import { retryUnlessFinal } from '@/lib/v2/client';
import { workloadsQuery } from '@/lib/v2/queries';

function useFleetReport(query: FleetQuery, enabled = true) {
  return useQuery({
    queryKey: ['v2', 'fleet', query],
    queryFn: () => apiV2.getFleet(query),
    enabled,
    refetchInterval: (q) => fleetRefetchInterval(q.state.data, q.state.dataUpdateCount),
    structuralSharing: (previous, next) => keepLoadedSteps(previous as FleetReport | undefined, next as FleetReport),
    retry: retryUnlessFinal,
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

  const scan = useQuery(workloadsQuery());
  const rows = scan.data?.rows;
  const namespaces = useMemo(() => fleetNamespaces(rows ?? [], view), [rows, view]);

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
    scan,
    namespaces,
    update,
  };
}

export type FleetOverviewState = ReturnType<typeof useFleetOverview>;
