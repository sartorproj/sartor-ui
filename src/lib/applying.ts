import { formatCount, type Tone } from './format';
import type { ServerState } from './server';
import type { Schemas } from './v2/client';
import { sentence } from './words';

type Change = Pick<Schemas['Change'], 'applyWith' | 'applied' | 'phase'>;
type Applying = Schemas['Applying'];
type Namespace = Schemas['ApplyingNamespace'];
type Brake = Schemas['Brake'];

const CAPABILITY = 'apply/v1';

/** Whether the agent of the cluster is allowed to change pods, which is off by default. */
export const canApply = (cluster: Pick<Schemas['Cluster'], 'agent'>): boolean => !!cluster.agent?.capabilities?.includes(CAPABILITY);

export const someCanApply = ({ clusters }: ServerState): boolean => clusters.some(canApply);

export const isInCluster = (change: Pick<Partial<Schemas['Change']>, 'applyWith'>): boolean => change.applyWith === 'agent';

interface Stage {
  label: string;
  tone: Tone;
  hint: string;
}

const STAGES: Record<string, Stage> = {
  Checking: { label: 'Checking', tone: 'info', hint: 'The agent checks whether it can make the change. No pod was changed yet.' },
  First: { label: 'Trying one pod', tone: 'info', hint: 'One running pod has the new values. The others follow when it does well for 10 minutes.' },
  Batches: { label: 'Changing the others', tone: 'info', hint: 'The first pod did well. The others get the values a few at a time, and new pods start with them.' },
  Waiting: { label: 'Waiting for new pods', tone: 'info', hint: 'New pods start with the values. The rest get them when they are replaced, for example with the next deployment.' },
  Watching: { label: 'Watching', tone: 'info', hint: 'The pods have the values, and the agent watches how they do.' },
  Done: { label: 'Applied', tone: 'good', hint: 'The pods have the values, and new ones start with them.' },
  Undoing: { label: 'Being undone', tone: 'warn', hint: 'New pods start with the values of the workload again. Running ones get them as far as that works without a restart.' },
  Undone: { label: 'Undone', tone: 'neutral', hint: 'New pods start with the values of the workload again.' },
  Failed: { label: 'Failed', tone: 'bad', hint: "The agent doesn't go on with the change." },
  Superseded: { label: 'Superseded', tone: 'neutral', hint: 'The workload got other values, and those count.' },
};

/** How far the agent is. A newer one can have stages that this UI doesn't know. */
export function stageOf(phase: string | undefined): Stage {
  if (!phase) return { label: 'Sent to the agent', tone: 'info', hint: "The agent hasn't reported the change yet." };
  return Object.hasOwn(STAGES, phase) ? STAGES[phase] : { label: phase, tone: 'neutral', hint: '' };
}

/** "7 of 10 pods have the values"; undefined when the agent doesn't say. */
export function liveText(applied: Schemas['ChangeApplied'] | undefined): string | undefined {
  const { live, wanted } = applied ?? {};
  if (live === undefined || wanted === undefined) return undefined;
  if (wanted === 0) return 'No pod runs now';
  return `${formatCount(live)} of ${formatCount(wanted)} ${wanted === 1 ? 'pod has' : 'pods have'} the values`;
}

/** An annotation keeps the agent from going on, but takes nothing back. */
export const isHeldUp = ({ over, reason }: Schemas['ChangeApplied']): boolean => !over && reason === 'OptedOut';

const NOTICES: Record<string, string> = {
  MemoryWithNextPod: 'Less memory only with new pods',
  NeedsRestart: 'Only with a restart',
  NoRoom: 'No room on the node',
  NodesNotReadable: "The agent can't see how full the nodes are",
  ChangedByOthers: 'Somebody else changed these pods',
  Refused: 'Refused by the cluster',
  NotRunning: 'Not running yet',
  NoAnswer: 'No answer from the node',
  UndoNeedsRestart: 'Undone only with a restart',
};

/** What a notice is about in a few words; its message has the details. */
export const noticeLabel = ({ reason }: Pick<Schemas['AppliedNotice'], 'reason'>): string | undefined => (Object.hasOwn(NOTICES, reason) ? NOTICES[reason] : undefined);

/** "web-1, web-2 and 5 more pods"; undefined when the agent names none. */
export function noticePods({ pods = [], count = pods.length }: Schemas['AppliedNotice']): string | undefined {
  if (pods.length === 0) return count > 0 ? `${formatCount(count)} ${count === 1 ? 'pod' : 'pods'}` : undefined;
  const more = count - pods.length;
  return more > 0 ? `${pods.join(', ')} and ${formatCount(more)} more` : pods.join(', ');
}

const UNDOING: ReadonlySet<string | undefined> = new Set(['Undoing', 'Undone', 'Superseded']);
/** Nothing was applied, or it doesn't count any more. */
const NOTHING: ReadonlySet<string> = new Set(['proposed', 'withdrawn', 'rejected', 'superseded', 'undone'] satisfies Schemas['ChangePhase'][]);

/** Whether somebody already asked to undo it. The server can be asked again when the agent refused. */
export const undoAsked = (applied: Schemas['ChangeApplied'] | undefined): boolean => !!applied?.undo && !applied.undo.error;

/** Whether there is something to undo. The server decides in the end. */
export const isUndoable = ({ applyWith, applied, phase }: Change): boolean =>
  applyWith === 'agent' && !!applied && !applied.over && !NOTHING.has(phase) && !UNDOING.has(applied.phase) && !undoAsked(applied);

const FOR_NEW_PODS: ReadonlySet<string | undefined> = new Set(['Batches', 'Waiting', 'Watching', 'Done']);

/** Whether new pods start with other values than those of the workload, so that Git and the cluster differ. */
export const differsFromGit = (change: Change): boolean => isUndoable(change) && FOR_NEW_PODS.has(change.applied?.phase);

/* Pauses and stops */

/** The one that counts for a namespace: a stop is more than a pause. */
export function brakeFor(brakes: Brake[], namespace?: string): Brake | undefined {
  const found = brakes.filter((b) => !b.namespace || b.namespace === namespace);
  return found.find((b) => b.level === 'stop') ?? found[0];
}

export interface BrakeState {
  label: string;
  tone: Tone;
  text: string;
  /** Who has to end it. */
  ends?: 'namespace' | 'cluster' | 'kubectl';
}

/** Whether the agent goes on in a namespace, from what it reported and what it was asked for. */
export function namespaceState(n: Namespace, brakes: Brake[]): BrakeState {
  const brake = brakeFor(brakes, n.name);
  const ends = brake && !brakes.some((b) => b.namespace === n.name) ? 'cluster' : 'namespace';
  if (n.stoppedInCluster) return { label: 'Stopped in the cluster', tone: 'bad', text: 'Somebody stopped the changes with kubectl. Only that can end it.', ends: 'kubectl' };
  if (brake?.level === 'stop' && !n.stopped) return { label: 'Stops soon', tone: 'bad', text: "The agent hasn't said yet that it stopped.", ends };
  if (n.stopped) return brake?.level === 'stop' ? { label: 'Stopped', tone: 'bad', text: 'New pods start with the values of their workload. Running pods keep what they have.', ends } : { label: 'Goes on soon', tone: 'info', text: "The agent hasn't said yet that it goes on." };
  if (n.pausedByAgent) return { label: 'Paused by the agent', tone: 'warn', text: 'It had to undo several changes. Look at them before you let it go on.', ends: 'namespace' };
  if (brake && !n.paused) return { label: 'Pauses soon', tone: 'warn', text: "The agent hasn't said yet that it paused.", ends };
  if (n.paused) return brake ? { label: 'Paused', tone: 'warn', text: 'No pod is changed. New pods still get the values of earlier changes.', ends } : { label: 'Goes on soon', tone: 'info', text: "The agent hasn't said yet that it goes on." };
  return { label: 'On', tone: 'good', text: '' };
}

/** What the agent of a cluster knows about its pauses and stops. */
export const brakeNote = ({ sentAt, error }: Brake): string | undefined =>
  error ? `The agent didn't do it: ${sentence(error)}` : sentAt ? undefined : "The agent wasn't told yet. It is told as soon as it is connected.";

/** Some changes that need a look: the agent gave up on them. */
export const failedIn = ({ namespaces }: Applying): Namespace['changes'] => namespaces.flatMap((n) => n.changes.filter((c) => c.phase === 'Failed'));

/** The command that ends a stop that was made in the cluster. */
export const endStopCommand = (namespace: string): string => `kubectl patch appliedresources applied -n ${namespace} --type merge -p '{"stopped":false}'`;
