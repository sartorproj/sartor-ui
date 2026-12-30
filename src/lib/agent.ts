import type { PillTone } from '@/components/ops';
import { formatCount, pluralCount } from './format';
import type { Schemas } from './v2/client';

export type Agent = Schemas['Agent'];

interface StateView {
  label: string;
  tone: PillTone;
  /** Lower comes first. */
  rank: number;
  hint: string;
}

const STATES: Record<Schemas['AgentState'], StateView> = {
  tooOld: { label: 'Agent too old', tone: 'bad', rank: 0, hint: 'The server refuses this agent until it is updated.' },
  unreachable: { label: 'Unreachable', tone: 'bad', rank: 0, hint: 'The agent has been away for more than 15 minutes. Check that it runs and reaches the server.' },
  disconnected: { label: 'Disconnected', tone: 'warn', rank: 1, hint: 'The agent lost its connection a few minutes ago, as during an update.' },
  waiting: { label: 'Waiting for the agent', tone: 'info', rank: 2, hint: 'No agent has registered yet.' },
  connected: { label: 'Connected', tone: 'good', rank: 3, hint: 'The agent is connected.' },
};

/** Newer servers can have states that this UI doesn't know. */
export const agentState = (agent: Agent): StateView =>
  (STATES as Partial<Record<string, StateView>>)[agent.state] ?? { label: agent.state, tone: 'neutral', rank: 1, hint: 'This UI does not know this state. Update it.' };

/** Whether what the server knows about the cluster stopped changing. */
export const isAway = (agent: Agent | undefined): boolean => !!agent && agent.state !== 'connected' && agent.state !== 'waiting';

/** What the agent can't read, as one line per kind. */
export function collectorNotes(agent: Agent): string[] {
  return agent.missingCollectors.map((c) => {
    const kind = c.group ? `${c.kind}.${c.group}` : c.kind;
    const why = c.state === 'forbidden' ? 'no permission' : c.state === 'failed' ? 'reading failed' : c.omitted ? `${pluralCount(c.omitted, 'object')} too large` : c.state;
    const count = c.state !== 'active' && c.omitted ? `, ${formatCount(c.omitted)} too large` : '';
    return `${kind}: ${why}${count}${c.message ? ` (${c.message})` : ''}`;
  });
}

/** A name as one word for a shell. */
export const shellWord = (value: string): string => (/^[\w@%+=:,./-]+$/.test(value) && !value.startsWith('-') ? value : `'${value.replaceAll("'", `'\\''`)}'`);
