import type { Checked, ClusterMetrics } from '../api';
import type { components } from './schema.d.ts';

type Schemas = components['schemas'];

type Newer<Known extends { connected?: boolean }> = Omit<Known, 'connected'> & Checked;

/** The settings of sartor #122 and later, which say who checked the connections, and leave out what nobody knows. */
export type Settings = Omit<Schemas['Settings'], 'metricsSource' | 'gitProvider'> & {
  metricsSource: Newer<Schemas['Settings']['metricsSource']> & { clusters?: ClusterMetrics[] };
  gitProvider: Newer<Schemas['Settings']['gitProvider']>;
};
