import { isPerson } from './access';
import { actorText } from './changePhase';
import type { Tone } from './format';
import { isMissing, isProblem, type Schemas } from './v2/client';

export type Approval = Schemas['ChangeApproval'];
type Change = Schemas['Change'];
type Info = Schemas['ServerInfo'] | undefined;

const STATES: Record<Schemas['ApprovalState'], { label: string; tone: Tone; hint: string }> = {
  pending: { label: 'Waits for an approval', tone: 'warn', hint: 'Sartor changes nothing until somebody approves it' },
  approved: { label: 'Approved', tone: 'good', hint: 'Sartor applies it as soon as it can' },
  used: { label: 'Approved and used', tone: 'good', hint: 'Sartor began to apply it' },
  rejected: { label: 'Rejected', tone: 'bad', hint: 'The same values are not proposed again for some time' },
  expired: { label: 'Expired', tone: 'neutral', hint: 'Nobody decided in time, or the approval was not used in time' },
  ended: { label: 'Ended', tone: 'neutral', hint: 'Something else was in the way' },
};

/** States of a newer server keep their name. */
export const approvalState = (state: string): { label: string; tone: Tone; hint?: string } =>
  Object.hasOwn(STATES, state) ? STATES[state as Approval['state']] : { label: state, tone: 'neutral' };

/** How the values get to the workload. Only a way that this UI knows is called a pull request. */
export const isPullRequest = ({ applyWith }: Pick<Approval, 'applyWith'>): boolean => applyWith === 'pullRequest';

/** Whether policies can require approvals. They need people who can sign in. */
export const keepsApprovals = (info: Info, signIn: Schemas['SignIn'] | undefined): boolean => !!info && !!signIn && info.database !== 'none' && !info.missing.some((m) => m.feature === 'approvals');

/** Somebody who can approve somewhere. A session decides, never a token or a key. */
export const isApprover = (info: Info): boolean => isPerson(info) && info?.caller.credential === 'session' && info.caller.grants.some((g) => g.role === 'approver' || g.role === 'admin');

/**
 * Whether what the server has now is something else than what somebody may be about to approve. Then the
 * page keeps what it shows until they ask for the new values.
 */
export const isOther = (shown: Change | undefined, latest: Change): boolean =>
  shown?.approval?.state === 'pending' && (latest.id !== shown.id || latest.approval?.digest !== shown.approval.digest);

export interface ExactValue {
  what: string;
  before: string;
  /** Undefined when the change leaves it as it is. */
  after?: string;
}

const RESOURCES = { cpu: 'CPU', memory: 'Memory' } as const;

/** The values of a change as they are applied, without rounding or other units. */
export function exactValues({ before, written }: Pick<Change, 'before' | 'written'>): Array<{ container: string; values: ExactValue[] }> {
  const old = new Map(before.map((c) => [c.name, c]));
  return written.map((c) => ({
    container: c.name,
    values: (['requests', 'limits'] as const).flatMap((kind) => {
      const [from, to]: Array<Record<string, string | undefined>> = [old.get(c.name)?.[kind] ?? {}, c[kind] ?? {}];
      return [...new Set([...Object.keys(RESOURCES), ...Object.keys(from), ...Object.keys(to)])]
        .filter((name) => from[name] !== undefined || to[name] !== undefined)
        .map((name) => ({ what: `${Object.hasOwn(RESOURCES, name) ? RESOURCES[name as keyof typeof RESOURCES] : name} ${kind === 'requests' ? 'request' : 'limit'}`, before: from[name] ?? 'none', after: to[name] }));
    }),
  }));
}

/** The target of an autoscaler as it is applied. */
export const exactTarget = (value: Schemas['AutoscalingTargetValue'] | undefined): string =>
  value?.averageUtilization !== undefined ? `${value.averageUtilization}% of the request` : value?.averageValue !== undefined ? `${value.averageValue} per pod` : 'unknown';

/** Why nothing was decided. */
export function decisionProblem(error: unknown, doing: 'approve' | 'reject'): string {
  const nothing = `Nothing was ${doing === 'approve' ? 'approved' : 'rejected'}`;
  const message = error instanceof Error ? error.message : String(error);
  if (isProblem(error, 'change_differs')) return `${nothing}: the change is another one by now. Look at the new values first.`;
  if (isProblem(error, 'already_decided')) return `${nothing}: somebody else has decided already.`;
  if (isProblem(error, 'approval_ended')) return `${nothing}: the change doesn't wait for a decision any more.`;
  if (isProblem(error, 'approvals_unavailable')) return `${nothing}: this server has no approvals at the moment, because nobody can sign in.`;
  if (isProblem(error, 'own_request')) return `${nothing}: you asked for this change, so somebody else has to approve it.`;
  if (isProblem(error, 'session_required')) return `${nothing}: only somebody who signed in with a browser can decide.`;
  if (isMissing(error)) return `${nothing}: the change isn't there any more, or you may not see it.`;
  return `Could not ${doing} the change: ${message}`;
}

/** Who asked for the change: the people from the approval, or an unknown API key, before Sartor itself. */
export function requestedByText({ approval, requestedBy }: Pick<Change, 'approval' | 'requestedBy'>): string | undefined {
  if (approval) {
    const names = approval.requesters.map(actorText);
    if (approval.requesterUnknown) names.push("an API key whose person isn't known");
    if (names.length > 0) return names.length === 1 && approval.requesterUnknown ? "An API key whose person isn't known" : names.join(', ');
  }
  return requestedBy ? actorText(requestedBy) : undefined;
}
