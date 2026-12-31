import type { components } from '../lib/v2/schema.d.ts';

type Info = components['schemas']['ServerInfo'];

export interface Scenario {
  description: string;
  clusters: string[];
  /** The only ones that the caller sees. */
  namespaces?: string[];
  database: Info['database'];
  caller: Info['caller'];
  /** The server has nothing to show yet. */
  empty?: boolean;
  /**
   * What is known about the metrics: nothing yet right after the start (`unknown`), or that they don't answer
   * (`failing`). `none` is without an Atelier.
   */
  atelier?: 'unknown' | 'working' | 'failing' | 'none';
  /** The server looked for workloads and found some. */
  found?: { workloads: number; analyzed: number };
  /** The server opens no pull requests. */
  recommends?: boolean;
  /** `down` answers with 503, `old` knows no API v2. */
  server?: 'down' | 'old';
  /** From before it said what it can do: no alerts and no integrations. */
  previous?: boolean;
  /** How many alerts there are beside the usual ones. */
  moreAlerts?: number;
}

const CLUSTERS = ['prod-east', 'prod-west', 'staging'];

/** With the rights as newer servers list them, which others don't send. */
function caller(role: 'viewer' | 'operator' | 'admin', clusters?: string[], namespaces?: string[]): Info['caller'] {
  const limit = clusters && { clusters };
  const answer = { role, authenticated: true, ...limit, grants: [{ role, ...limit, ...(namespaces && { namespaces }) }] };
  return answer;
}

const full: Scenario = { description: 'Three clusters, 51 workloads, and some problems', clusters: CLUSTERS, database: 'ready', caller: caller('admin') };

export const SCENARIOS = {
  full,
  one: { ...full, description: 'One cluster', clusters: ['prod-east'] },
  empty: { ...full, description: 'Just installed: one cluster, its agent is expected, and nothing was looked at yet', clusters: ['prod-east'], empty: true, atelier: 'unknown', recommends: true },
  fresh: { ...full, description: 'A few minutes after the installation with Helm, seen with the key of the UI', clusters: ['local'], empty: true, atelier: 'working', found: { workloads: 15, analyzed: 4 }, recommends: true, caller: caller('viewer') },
  'fresh-admin': { ...full, description: 'The same, for an admin', clusters: ['local'], empty: true, atelier: 'working', found: { workloads: 15, analyzed: 4 }, recommends: true },
  'fresh-nometrics': { ...full, description: "Just installed, and the metrics don't answer", clusters: ['local'], empty: true, atelier: 'failing', recommends: true },
  'fresh-noatelier': { ...full, description: 'Just installed without the address of the metrics', clusters: ['local'], empty: true, atelier: 'none', recommends: true },
  nodb: { ...full, description: 'A server without a database', clusters: ['prod-east'], database: 'none' },
  viewer: { ...full, description: 'Someone who may only look', caller: caller('viewer') },
  limited: { ...full, description: 'A key for one of the clusters', clusters: ['prod-west'], caller: caller('admin', ['prod-west']) },
  namespace: { ...full, description: 'A key for one namespace', clusters: ['prod-east'], namespaces: ['shop'], caller: caller('operator', ['prod-east'], ['shop']) },
  many: { ...full, description: 'Thousands of alerts', moreAlerts: 3000 },
  previous: { ...full, description: 'A server of the release before, without alerts and integrations', previous: true },
  down: { ...full, description: "The server doesn't answer", server: 'down' },
  old: { ...full, description: 'A server that is too old for this UI', server: 'old' },
} satisfies Record<string, Scenario>;

export type ScenarioName = keyof typeof SCENARIOS;

export const isScenario = (name: string | null | undefined): name is ScenarioName => !!name && Object.hasOwn(SCENARIOS, name);
