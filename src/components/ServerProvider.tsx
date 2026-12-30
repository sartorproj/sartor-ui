import { useMemo, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { serverState, ServerContext } from '@/lib/server';
import { clustersQuery, serverInfoQuery } from '@/lib/v2/queries';

/** Loads what the server is, what the caller may see and which clusters there are. */
export function ServerProvider({ children }: { children: ReactNode }) {
  const info = useQuery(serverInfoQuery()).data;
  const clusters = useQuery({ ...clustersQuery(), enabled: !!info }).data;
  const state = useMemo(() => serverState(info, clusters), [info, clusters]);
  return <ServerContext value={state}>{children}</ServerContext>;
}
