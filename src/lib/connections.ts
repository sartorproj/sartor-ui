import { gitConnectionNotice, gitProviderLabel } from './gitops';
import { metricsSource } from './metricsSource';
import { atelierSummary } from './v2/adapters';
import type { Schemas } from './v2/client';

/**
 * - `unchecked`: nobody looked. Only the controller checks the connections of the Atelier, and an
 *   installation with a server and agents has none, so there "not connected" says nothing.
 * - `off`: not used, which is fine.
 */
export type ConnectionState = 'works' | 'failed' | 'unchecked' | 'off';

export interface Connection {
  label: string;
  state: ConnectionState;
  /** What was seen, or what is wrong. */
  text: string;
  /** Works, but somebody should look at it. */
  warning?: string;
}

interface Seen {
  info?: Schemas['ServerInfo'];
  clusters?: Schemas['Cluster'][];
  scans?: Schemas['ClusterDiscovery'][];
}

export const recommendsOnly = (info: Schemas['ServerInfo'] | undefined): boolean => !!info?.missing.some((m) => m.feature === 'gitWriteback');

/** The metrics of the Atelier: what the server says about them, or else what reading them led to. */
export function metricsConnection(settings: Schemas['Settings'], { clusters = [], scans = [] }: Seen): Connection {
  const { label, connected, problem } = metricsSource(atelierSummary(settings));
  if (connected) return { label, state: 'works', text: `${label} answers.` };
  if (problem) return { label, state: 'failed', text: problem };

  const central = clusters.flatMap(({ agent }) => (agent?.metrics?.source === 'central' ? [agent.metrics] : []));
  const error = central.find((m) => m.error)?.error;
  if (error) return { label, state: 'failed', text: error };
  const own = clusters.filter((c) => !c.agent?.metrics || c.agent.metrics.source === 'central').map((c) => c.name);
  const read = central.some((m) => m.checkedAt) || scans.some((s) => own.includes(s.cluster) && s.state === 'ready' && !s.failedAt && !s.partial);
  return read ? { label, state: 'works', text: `Sartor reads the usage from ${label}.` } : { label, state: 'unchecked', text: `Nothing was read from ${label} yet.` };
}

/** Git, which is only needed for pull requests. */
export function gitConnection(settings: Schemas['Settings'], info: Schemas['ServerInfo'] | undefined): Connection {
  const label = gitProviderLabel(settings.gitProvider.type) ?? 'Git';
  const notice = gitConnectionNotice(atelierSummary(settings));
  const said = notice && [notice.title, notice.message].filter(Boolean).join(': ');
  if (recommendsOnly(info)) return { label, state: 'off', text: 'Pull requests are turned off, so Sartor only recommends.' };
  if (settings.gitProvider.connected) return { label, state: 'works', text: `${label} accepts the token.`, warning: said };
  return said ? { label, state: 'failed', text: said } : { label, state: 'unchecked', text: `Whether ${label} accepts the token is not known. The first pull request shows it.` };
}

/** A tool that is turned on in the Atelier. */
export function toolConnection(label: string, connected: boolean | undefined): Connection {
  if (connected) return { label, state: 'works', text: `${label} answers.` };
  return connected === false ? { label, state: 'failed', text: `${label} doesn't answer. The status of the Atelier says why.` } : { label, state: 'unchecked', text: `Whether ${label} answers is not known.` };
}
