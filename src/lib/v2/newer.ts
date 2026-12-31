import type { components } from './schema.d.ts';

/** What newer servers send and the copy of the specification doesn't have yet. Goes away with an update of `api/v2.yaml`. */

/** What fixed rules of the server make of the evidence. */
export interface Cause {
  confidence: 'likely' | 'possible' | 'unknown';
  kind?: string;
  /** One sentence. */
  summary: string;
  reasons: string[];
  /** What couldn't be looked at. */
  missing: string[];
  /** The `id` of the change that it is about. */
  change?: string;
}

/** Without a cause from servers that look for none. */
export type Evidence = components['schemas']['AlertEvidence'] & { cause?: Cause };
