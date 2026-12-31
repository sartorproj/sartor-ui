import type { SummaryWarning } from './tailoringDetail';
import { isFiniteNumber, pluralCount, type Tone } from './format';
import { known, reasonText } from './scalingForecast';
import type { Schemas } from './v2/client';

type Trigger = Schemas['ForecastTrigger'];
type State = Trigger['state'];

/** The pull request of the workload. The API has no link of its own for the trigger. */
export interface OpenPullRequest {
  label: string;
  url?: string;
  state?: string;
}

const STATES: Record<State, { label: string; tone: Tone; text: string }> = {
  notAdded: { label: 'Not added', tone: 'neutral', text: 'KEDA doesn’t scale on the forecast yet.' },
  proposed: { label: 'Waits for the merge', tone: 'info', text: 'KEDA doesn’t scale on the forecast before the open pull request is merged.' },
  starting: { label: 'Starting', tone: 'info', text: 'The ScaledObject has the trigger since a moment ago. KEDA should read it within 10 minutes.' },
  read: { label: 'In use', tone: 'good', text: 'KEDA also scales on the forecast. It can only add pods to what the other triggers ask for.' },
  notRead: { label: 'Not read', tone: 'warn', text: 'The ScaledObject has the trigger, but KEDA doesn’t read it. The other triggers go on as before.' },
  removed: { label: 'Removed', tone: 'warn', text: 'KEDA doesn’t scale on the forecast. To get the trigger back, choose “Only show it”, wait for the next analysis, and then choose “Let KEDA scale on it” again.' },
  leftOver: { label: 'To be removed', tone: 'warn', text: 'The setting doesn’t let KEDA scale on the forecast any more, so the trigger adds no pods. It stays until it is taken out of Git. Sartor proposes that in a pull request, if it may write to Git.' },
};

/** `starting` before the cluster has what was merged. */
const NOT_DEPLOYED = { label: 'Merged, not applied in the cluster yet', tone: 'info' as const, text: 'KEDA scales on the forecast once the ScaledObject in the cluster has the trigger.' };

/** For a reason without a message. */
const REASONS: Record<string, string> = {
  ForecastNotReady: 'The forecast hasn’t passed all checks yet.',
  NotReady: 'The forecast hasn’t passed all checks yet.',
  NoAddress: 'The agent of the cluster doesn’t offer forecasts to KEDA. Start it with --forecast-bind-address.',
  AgentTooOld: 'The agent of the cluster is too old.',
  WriteBackOff: 'Sartor doesn’t write to Git.',
  NotInGit: 'The ScaledObject wasn’t found in Git.',
  NotEditable: 'Sartor can’t change the file with the ScaledObject.',
  SharedFile: 'Other workloads use the same file.',
  PullRequestClosed: 'The pull request with the trigger was closed without merging it.',
  OpenPullRequest: 'Another pull request of the workload has to be merged or closed first.',
  NotAnalyzed: 'The next analysis proposes the trigger.',
  ModeOff: 'The setting doesn’t let KEDA scale on the forecast.',
  RemovedByHand: 'The ScaledObject doesn’t have the trigger any more.',
  NotDeployed: 'The tool that deploys the workload hasn’t applied the merged file yet.',
  KedaTooOld: 'With KEDA before 2.17, Sartor doesn’t add a fallback, and doesn’t add the trigger to a ScaledObject that already has one. Update KEDA to 2.17 or newer.',
  NeverRead: 'KEDA hasn’t read the trigger yet. Check its address, the service of the agent, and the network rules between KEDA and the agent.',
  NotReadAnyMore: 'KEDA hasn’t read the trigger for more than 10 minutes. Check its address, the service of the agent, and the network rules between KEDA and the agent.',
};

/** Why the agent answers 1, leaving the decision to the other triggers. */
const NO_PODS: Record<string, string> = {
  NotReceived: 'the agent has no forecast from the server yet',
  Expired: 'the last forecast is too old',
  Off: 'the setting doesn’t let KEDA scale on it',
  NotAccurate: 'the forecast isn’t good enough at the moment',
  TargetChanged: 'the target or the request changed since the forecast was made',
  ClockWrong: 'the clocks of the server and the agent are more than 15 minutes apart',
  ReadByAnother: 'the trigger of another ScaledObject reads this forecast',
};

/** The states in which the ScaledObject in the cluster has the trigger. */
const IN_CLUSTER: ReadonlySet<string> = new Set<State>(['starting', 'read', 'notRead', 'leftOver']);

/** The server's messages have no full stop at the end. */
const ended = (message: string) => (/[.!?]$/.test(message) ? message : `${message}.`);

const notDeployed = ({ state, reason }: Trigger) => state === 'starting' && reason?.code === 'NotDeployed';

const at = (time: string) => new Date(time).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });

function answerText({ pods, reason, validUntil }: NonNullable<Trigger['answer']>): { value: string; note?: string } {
  const until = validUntil && `at most until ${at(validUntil)} without a newer forecast`;
  if (reason === 'Forecast') return { value: pluralCount(pods, 'pod'), note: until };
  return { value: pluralCount(pods, 'pod'), note: `${known(NO_PODS, reason) ?? reason}, so the other triggers decide` };
}

/** Without a fallback, KEDA keeps all pods while one of its triggers can't be read. */
function fallbackWarning(trigger: Trigger, pullRequest?: OpenPullRequest): SummaryWarning | undefined {
  const { state, fallback } = trigger;
  // The merged file can have a fallback that the cluster doesn't have yet.
  if (fallback !== false || notDeployed(trigger)) return undefined;
  if (IN_CLUSTER.has(state)) {
    return {
      key: 'fallback',
      title: 'The ScaledObject has no fallback',
      detail: ': while the agent is down, KEDA removes no pods. With KEDA 2.17 or newer, a fallback prevents that. Don’t add one with an older KEDA: it would scale to the fallback after a single failed read.',
      severe: false,
    };
  }
  if (state !== 'proposed' || (pullRequest?.state && pullRequest.state !== 'open') || trigger.reason?.code === 'PullRequestClosed') return undefined;
  return {
    key: 'fallback',
    title: 'The ScaledObject has no fallback now',
    detail: ': without one, KEDA removes no pods while the agent is down. With KEDA 2.17 or newer, Sartor adds one unless the file is Helm values; don’t add one with an older KEDA, because it would scale to the fallback after a single failed read.',
    severe: false,
  };
}

export interface ForecastTriggerView {
  label: string;
  tone: Tone;
  text: string;
  reason?: string;
  facts: Array<{ label: string; value: string; note?: string; mono?: boolean }>;
  warning?: SummaryWarning;
}

const RECENT_READ_MS = 10 * 60 * 1000;

export function forecastTriggerView(trigger: Trigger, pullRequest?: OpenPullRequest, now = Date.now()): ForecastTriggerView {
  const { state, reason, url, lastReadAt, answer } = trigger;
  const stillRead = state === 'removed' && !!lastReadAt && now - Date.parse(lastReadAt) < RECENT_READ_MS;
  let head = (notDeployed(trigger) ? NOT_DEPLOYED : known(STATES, state)) ?? { label: state, tone: 'neutral' as const, text: '' };
  if (state === 'proposed') {
    if (pullRequest?.state === 'closed' || reason?.code === 'PullRequestClosed') {
      head = { label: 'Pull request closed', tone: 'neutral', text: 'The pull request with the trigger was closed without merging it. Sartor proposes it again after the cooldown.' };
    } else if (pullRequest?.state === 'merged') {
      head = { label: 'Merged', tone: 'info', text: 'The pull request was merged. The next analysis checks whether the ScaledObject in the cluster has the trigger.' };
    }
  } else if (stillRead) {
    head = { label: 'Removed from Git', tone: 'warn', text: 'Taken out of Git, but the cluster still has it: KEDA goes on scaling on the forecast until the change is deployed.' };
  }
  const inCluster = (IN_CLUSTER.has(state) && !notDeployed(trigger)) || stillRead;
  // KEDA can read the trigger and still get nothing from it, or KEDA before 2.17 can have a dangerous fallback.
  const kedaTooOldLive = state === 'read' && reason?.code === 'KedaTooOld';
  const idle = state === 'read' && !!answer && answer.reason !== 'Forecast';
  const facts: ForecastTriggerView['facts'] = [];
  if (inCluster) {
    if (answer && isFiniteNumber(answer.pods)) facts.push({ label: 'The agent answers', ...answerText(answer) });
    facts.push({ label: 'Last read by KEDA', value: lastReadAt ? at(lastReadAt) : 'Never', note: lastReadAt && 'up to 5 minutes late' });
    if (url) facts.push({ label: 'Address in the cluster', value: url, mono: true });
  }
  return {
    label: kedaTooOldLive ? 'Update KEDA' : idle ? 'Read, adds no pods' : head.label,
    tone: kedaTooOldLive || idle ? 'warn' : head.tone,
    text: kedaTooOldLive
      ? 'KEDA reads the forecast, but with a fallback on KEDA before 2.17 a single failed read scales to the fallback. Sartor proposes taking the trigger out.'
      : idle
        ? 'KEDA reads the forecast, but it adds no pods now. The other triggers go on as before.'
        : head.text,
    reason: reason && ((reason.message && ended(reason.message)) || known(REASONS, reason.code) || reasonText(reason)),
    facts,
    warning: fallbackWarning(trigger, pullRequest),
  };
}
