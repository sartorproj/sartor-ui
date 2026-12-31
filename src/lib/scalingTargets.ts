import { DASH, isFiniteNumber } from './format';
import { formatResource, GIB, parseResource, signedTotal, type Resource } from './resourceUnits';
import { FIELDS, type ContainerResources, type ResourceField } from './tailoringDetail';
import { formatMoney } from './pricing';
import type { Schemas } from './v2/client';

type Autoscaling = Schemas['Autoscaling'];
type Target = Schemas['AutoscalingTarget'];

export const isConvertible = (a: Autoscaling | undefined): boolean => a?.targets.some((t) => t.state === 'convertible') === true;

export const CONVERTIBLE_LABEL = 'Convertible target';

const STATES: Record<Target['state'], { label: string; tone: 'good' | 'info' | 'neutral' }> = {
  converted: { label: 'Converted', tone: 'good' },
  convertible: { label: 'Can be converted', tone: 'good' },
  notConvertible: { label: 'Can’t be converted', tone: 'neutral' },
  waiting: { label: 'Not known yet', tone: 'info' },
  fixed: { label: 'Fixed value already', tone: 'neutral' },
};

/** The reasons known so far. Newer servers can send others, which are shown with their message. */
const REASONS: Record<string, string> = {
  ContainerWithoutRequest: 'A container has no request, so the percentage has no clear meaning.',
  VPAActive: 'A VPA changes the requests of this workload.',
  SeveralAutoscalers: 'More than one autoscaler scales this workload.',
  OwnedByOtherTool: 'Another tool creates this autoscaler and would undo the change.',
  NotLowered: 'Converting wouldn’t lower the request.',
  LimitTooLow: 'A limit or guardrail leaves too little room for a fixed value.',
  FixedReplicas: 'The autoscaler can’t change the number of pods.',
  UnsupportedKind: 'Sartor can’t change this kind of autoscaler.',
  AgentTooOld: 'The agent of this cluster is too old to check it.',
  MetricsOnly: 'This needs an agent in the cluster. The metrics alone don’t say enough about the autoscaler.',
  RolloutInProgress: 'A rollout is in progress.',
  Paused: 'The autoscaler is paused.',
  NoRunningPods: 'There are no running pods.',
  RequestNotConfirmed: 'The numbers of the autoscaler don’t confirm yet which request the percentage refers to.',
};

export interface TargetView {
  key: string;
  resource: Resource;
  autoscaler: string;
  container?: string;
  before: string;
  /** What the percentage refers to. */
  base?: string;
  after?: string;
  state: { label: string; tone: 'good' | 'info' | 'neutral' };
  reason?: string;
  /** What the server says beyond the reason. */
  detail?: string;
}

export interface ConversionRow {
  key: string;
  container: string;
  label: string;
  current: string;
  recommended: string;
  converted: string;
}

export interface ConversionSaving {
  resource: Resource;
  /** Changes of the requests, so less is negative. */
  converted: string;
  lower: boolean;
  recommended?: string;
}

export interface ScalingTargetsView {
  targets: TargetView[];
  values: ConversionRow[];
  savings: ConversionSaving[];
  /** Per month, for CPU and memory together. */
  cost?: { converted: string; recommended?: string };
  replicas?: number;
  /** What applies of the conversion, when there is something to say. */
  note?: string;
}

const KINDS: Record<string, string> = { HorizontalPodAutoscaler: 'HPA', ScaledObject: 'KEDA ScaledObject' };

function quantity(resource: Resource, text: string): string {
  return formatResource(resource, parseResource(text)) || text;
}

function targetValue({ averageUtilization, averageValue }: Schemas['AutoscalingTargetValue'], resource: Resource): string | undefined {
  if (averageUtilization !== undefined) return `${averageUtilization}%`;
  return averageValue && `${quantity(resource, averageValue)} per pod`;
}

function targetView(t: Target, index: number): TargetView {
  const known = t.reason !== undefined && Object.hasOwn(REASONS, t.reason) ? REASONS[t.reason] : undefined;
  const reason = known ?? t.message ?? t.reason;
  const value = (v: Schemas['AutoscalingTargetValue']) => {
    const text = targetValue(v, t.resource);
    return text && t.container ? text.replace(/ per pod$/, ' per container') : text;
  };
  return {
    key: String(index),
    resource: t.resource,
    autoscaler: `${Object.hasOwn(KINDS, t.autoscaler.kind) ? KINDS[t.autoscaler.kind] : t.autoscaler.kind} ${t.autoscaler.name}`,
    container: t.container,
    before: value(t.before) ?? 'Not known',
    base: t.before.averageUtilization !== undefined && t.requestBase ? `of ${quantity(t.resource, t.requestBase)}` : undefined,
    after: t.after && value(t.after),
    state: Object.hasOwn(STATES, t.state) ? STATES[t.state] : { label: t.state, tone: 'neutral' },
    reason,
    detail: t.message !== reason ? t.message : undefined,
  };
}

function conversionRows(converted: Autoscaling['containers'], containers: ContainerResources[]): ConversionRow[] {
  return (converted ?? []).flatMap(({ name, recommended }) => {
    const now = containers.find((c) => c.name === name);
    return (Object.keys(FIELDS) as ResourceField[]).flatMap((field) => {
      const { resource, kind, label } = FIELDS[field];
      const text = recommended[kind === 'request' ? 'requests' : 'limits']?.[resource];
      if (!text) return [];
      const show = (v: number | undefined) => (now ? formatResource(resource, v) || 'Not set' : DASH);
      return [{ key: `${name}/${field}`, container: name, label, current: show(now?.current[field]), recommended: show(now?.recommended[field]), converted: quantity(resource, text) }];
    });
  });
}

/** The API counts what is saved, the page shows how the requests change. */
function change(resource: Resource, saved: number): string {
  return saved === 0 ? 'no change' : signedTotal(resource, -saved * (resource === 'memory' ? GIB : 1));
}

function savingsOf(a: Autoscaling, normal: Schemas['WorkloadSavings'] | undefined): ConversionSaving[] {
  const out: ConversionSaving[] = [];
  const add = (resource: Resource, converted: number | undefined, recommended: number | undefined) => {
    if (!isFiniteNumber(converted)) return;
    out.push({
      resource,
      converted: change(resource, converted),
      lower: converted > 0,
      recommended: normal?.included && isFiniteNumber(recommended) ? change(resource, recommended) : undefined,
    });
  };
  add('cpu', a.savings?.cpuCores, normal?.cpu?.netCores);
  add('memory', a.savings?.memoryGiB, normal?.memory?.netGiB);
  return out;
}

function costOf(a: Autoscaling, normal: Schemas['WorkloadSavings'] | undefined, currency?: string): ScalingTargetsView['cost'] {
  const cost = a.savings?.cost;
  if (!cost) return undefined;
  return { converted: formatMoney(cost.netPerMonth, currency), recommended: normal?.included && normal.cost ? formatMoney(normal.cost.netPerMonth, currency) : undefined };
}

function noteOf(a: Autoscaling): string | undefined {
  if (a.message) return a.message;
  if (a.utilizationTargets === 'convert') return 'Converting is turned on for this workload, but for now the result is only shown here. The recommendation and pull requests don’t include it, and Sartor doesn’t change the autoscaler.';
  if (isConvertible(a)) return 'For now, this only shows what converting would allow. The recommendation and pull requests don’t include it, and Sartor doesn’t change the autoscaler.';
  return undefined;
}

/** What the API says about converting percentage targets; undefined when nothing scales the workload on CPU or memory. */
export function scalingTargetsView(w: Pick<Schemas['WorkloadDetail'], 'autoscaling' | 'savings' | 'pricing'>, containers: ContainerResources[]): ScalingTargetsView | undefined {
  const a = w.autoscaling;
  if (!a || a.targets.length === 0) return undefined;
  return {
    targets: a.targets.map(targetView),
    values: conversionRows(a.containers, containers),
    savings: savingsOf(a, w.savings),
    cost: costOf(a, w.savings, w.pricing?.currency),
    replicas: a.savings?.replicas,
    note: noteOf(a),
  };
}
