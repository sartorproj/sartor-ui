import type { Tone } from './format';
import type { Schemas } from './v2/client';

type Phase = Schemas['ChangePhase'];

const PHASES: Record<Phase, { label: string; tone: Tone; hint: string }> = {
  proposed: { label: 'Waiting', tone: 'info', hint: 'There is no pull request yet' },
  opened: { label: 'Open', tone: 'info', hint: 'The pull request is open' },
  merged: { label: 'Merged', tone: 'info', hint: "The new values aren't in the cluster yet" },
  rolledOut: { label: 'Rolled out', tone: 'info', hint: 'The pods have the new values, and Sartor watches them' },
  verified: { label: 'Verified', tone: 'good', hint: 'The workload runs as well as before' },
  regressed: { label: 'Regressed', tone: 'bad', hint: 'The workload runs worse than before' },
  inconclusive: { label: 'Inconclusive', tone: 'warn', hint: "Sartor couldn't tell how the workload runs, or the values never arrived" },
  closed: { label: 'Closed', tone: 'neutral', hint: 'The pull request was closed without merging it' },
  ignored: { label: 'Ignored', tone: 'neutral', hint: 'The pull request was closed with the label sartor-ignore, so there is no other one' },
  withdrawn: { label: 'Withdrawn', tone: 'neutral', hint: 'The change was given up before there was a pull request' },
};

/** Phases a newer server may add keep their name. */
export const changePhase = (phase: string): { label: string; tone: Tone; hint?: string } =>
  Object.hasOwn(PHASES, phase) ? PHASES[phase as Phase] : { label: phase, tone: 'neutral' };

export interface ChangeFilter {
  value: string;
  label: string;
  /** None for everything that has a pull request. */
  phases?: Array<Phase | 'all'>;
}

export const CHANGE_FILTERS: readonly ChangeFilter[] = [
  { value: '', label: 'All', phases: ['all'] },
  { value: 'pull-request', label: 'With a pull request' },
  { value: 'waiting', label: 'Waiting for a pull request', phases: ['proposed'] },
  { value: 'open', label: 'Open', phases: ['opened'] },
  { value: 'rollout', label: 'Merged, being watched', phases: ['merged', 'rolledOut'] },
  { value: 'regressed', label: 'Regressed', phases: ['regressed'] },
  { value: 'verified', label: 'Verified', phases: ['verified'] },
  { value: 'inconclusive', label: 'Inconclusive', phases: ['inconclusive'] },
  { value: 'closed', label: 'Closed without a merge', phases: ['closed', 'ignored'] },
  { value: 'withdrawn', label: 'Withdrawn', phases: ['withdrawn'] },
];

export function actorText({ kind, name }: Schemas['AuditActor']): string {
  if (kind === 'apiKey') return `API key ${name}`;
  if (kind === 'agent') return `agent ${name}`;
  return name || kind;
}
