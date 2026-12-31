import type { SummaryWarning } from './tailoringDetail';
import { isFiniteNumber, pluralCount, type Tone } from './format';
import { known, reasonText } from './scalingForecast';
import type { Schemas } from './v2/client';

type Trigger = Schemas['ForecastTrigger'];
type State = Trigger['state'];

/** The open pull request of the workload. The API has no link of its own for the trigger. */
export interface OpenPullRequest {
  label: string;
  url?: string;
}

const STATES: Record<State, { label: string; tone: Tone; text: string }> = {
  notAdded: { label: 'Not added', tone: 'neutral', text: 'KEDA doesn’t scale on the forecast yet.' },
  proposed: { label: 'Waits for the merge', tone: 'info', text: 'KEDA doesn’t scale on the forecast before the open pull request is merged.' },
  starting: { label: 'Starting', tone: 'info', text: 'The ScaledObject has the trigger since a moment ago. KEDA should read it within 10 minutes.' },
  read: { label: 'In use', tone: 'good', text: 'KEDA also scales on the forecast. It can only add pods to what the other triggers ask for.' },
  notRead: { label: 'Not read', tone: 'warn', text: 'The ScaledObject has the trigger, but KEDA doesn’t read it. The other triggers go on as before.' },
  removed: { label: 'Removed', tone: 'warn', text: 'KEDA doesn’t scale on the forecast. To get the trigger back, choose “Only show it” or “Off”, wait for the next analysis, and then choose “Let KEDA scale on it” again.' },
  leftOver: { label: 'To be removed', tone: 'warn', text: 'The setting doesn’t let KEDA scale on the forecast any more, so the trigger adds no pods. A pull request removes it from the ScaledObject.' },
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
function fallbackWarning(trigger: Trigger): SummaryWarning | undefined {
  const { state, fallback } = trigger;
  // The merged file can have a fallback that the cluster doesn't have yet.
  if (fallback !== false || notDeployed(trigger)) return undefined;
  if (IN_CLUSTER.has(state)) {
    return { key: 'fallback', title: 'The ScaledObject has no fallback', detail: ': while the agent is down, KEDA removes no pods. A fallback in the ScaledObject prevents that.', severe: false };
  }
  if (state !== 'proposed') return undefined;
  return { key: 'fallback', title: 'Check the pull request for a fallback', detail: ': the ScaledObject has none now. Without one, KEDA removes no pods while the agent is down. Sartor doesn’t add one to Helm values.', severe: false };
}

export interface ForecastTriggerView {
  label: string;
  tone: Tone;
  text: string;
  reason?: string;
  facts: Array<{ label: string; value: string; note?: string; mono?: boolean }>;
  warning?: SummaryWarning;
}

export function forecastTriggerView(trigger: Trigger): ForecastTriggerView {
  const { state, reason, url, lastReadAt, answer } = trigger;
  const { label, tone, text } = (notDeployed(trigger) ? NOT_DEPLOYED : known(STATES, state)) ?? { label: state, tone: 'neutral' as const, text: '' };
  const inCluster = IN_CLUSTER.has(state) && !notDeployed(trigger);
  // KEDA can read the trigger and still get nothing from it.
  const idle = state === 'read' && !!answer && answer.reason !== 'Forecast';
  const facts: ForecastTriggerView['facts'] = [];
  if (inCluster) {
    if (answer && isFiniteNumber(answer.pods)) facts.push({ label: 'The agent answers', ...answerText(answer) });
    facts.push({ label: 'Last read by KEDA', value: lastReadAt ? at(lastReadAt) : 'Never', note: lastReadAt && 'up to 5 minutes late' });
    if (url) facts.push({ label: 'Address in the cluster', value: url, mono: true });
  }
  return {
    label: idle ? 'Read, adds no pods' : label,
    tone: idle ? 'warn' : tone,
    text: idle ? 'KEDA reads the forecast, but it adds no pods now. The other triggers go on as before.' : text,
    reason: reason && ((reason.message && ended(reason.message)) || known(REASONS, reason.code) || reasonText(reason)),
    facts,
    warning: fallbackWarning(trigger),
  };
}
