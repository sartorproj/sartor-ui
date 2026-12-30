import { createContext, useCallback, useContext, useMemo } from 'react';
import { useSearchParams } from 'react-router';
import { selectedClusters } from './paths';
import type { Schemas } from './v2/client';

export interface ServerState {
  /** Undefined until the server answered. */
  info?: Schemas['ServerInfo'];
  clusters: Schemas['Cluster'][];
  /** The server can't read its agents now, so clusters can be missing and none has an agent. */
  agentsUnavailable: boolean;
  /** With a single cluster its name only takes space. */
  showClusters: boolean;
  /** Whether the API v1 answers this caller. It doesn't know clusters, so keys limited to some can't use it. */
  v1: boolean;
}

export const ServerContext = createContext<ServerState>({ clusters: [], agentsUnavailable: false, showClusters: true, v1: true });

export const useServer = () => useContext(ServerContext);

export function serverState(info: Schemas['ServerInfo'] | undefined, list?: Schemas['ClusterList']): ServerState {
  const clusters = list?.items ?? [];
  return { info, clusters, agentsUnavailable: list?.agentsUnavailable === true, showClusters: clusters.length > 1, v1: !!info && !info.caller.clusters };
}

/** The clusters picked with the cluster switch; none means all. */
export function useSelectedClusters(): [string[], (clusters: string[]) => void] {
  const [params, setParams] = useSearchParams();
  const key = params.toString();
  const selected = useMemo(() => selectedClusters(new URLSearchParams(key)), [key]);
  const select = useCallback(
    (clusters: string[]) =>
      setParams((current) => {
        const next = new URLSearchParams(current);
        next.delete('cluster');
        for (const cluster of clusters) next.append('cluster', cluster);
        // Another selection has other pages.
        next.delete('offset');
        return next;
      }),
    [setParams],
  );
  return [selected, select];
}

/** Whether a workload is in one of the picked clusters. */
export const inClusters = (selected: string[], cluster: string) => selected.length === 0 || selected.includes(cluster);
