import type { components } from '../lib/v2/schema.d.ts';

type Info = components['schemas']['ServerInfo'];

export interface Scenario {
  description: string;
  clusters: string[];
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
  /** The clusters whose agents may apply changes without Git. */
  applies?: string[];
  /** `down` answers with 503, `old` knows no API v2. */
  server?: 'down' | 'old';
}

const CLUSTERS = ['prod-east', 'prod-west', 'staging'];

/** With the rights as newer servers list them, which others don't send. */
function caller(role: 'viewer' | 'operator' | 'admin', clusters?: string[]): Info['caller'] {
  const limit = clusters && { clusters };
  const answer = { role, authenticated: true, ...limit, grants: [{ role, ...limit }] };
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
  applying: { ...full, description: 'Two agents apply changes without Git', applies: ['prod-east', 'staging'] },
  'applying-viewer': { ...full, description: 'The same, for someone who may only look', applies: ['prod-east', 'staging'], caller: caller('viewer') },
  viewer: { ...full, description: 'Someone who may only look', caller: caller('viewer') },
  limited: { ...full, description: 'A key for one of the clusters', clusters: ['prod-west'], caller: caller('admin', ['prod-west']) },
  down: { ...full, description: "The server doesn't answer", server: 'down' },
  old: { ...full, description: 'A server that is too old for this UI', server: 'old' },
} satisfies Record<string, Scenario>;

export type ScenarioName = keyof typeof SCENARIOS;

export const isScenario = (name: string | null | undefined): name is ScenarioName => !!name && Object.hasOwn(SCENARIOS, name);
