import type { StateKind } from '@/components/State';
import type { AttentionItem } from '@/areas/types';
import { formatMoney } from './pricing';
import { MINUS, pluralCount, type Tone } from './format';
import type { Schemas } from './v2/client';

export type Alert = Schemas['Alert'];
type Severity = Schemas['AlertSeverity'];

const own = <T>(map: Record<string, T>, key: string): T | undefined => (Object.hasOwn(map, key) ? map[key] : undefined);

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** "less than a minute", "18 minutes", "3 hours", "2 days" */
export function duration(ms: number): string {
  if (!(ms >= MINUTE)) return 'less than a minute';
  if (ms < HOUR) return pluralCount(Math.floor(ms / MINUTE), 'minute');
  if (ms < 2 * DAY) return pluralCount(Math.floor(ms / HOUR), 'hour');
  return pluralCount(Math.floor(ms / DAY), 'day');
}

export const ago = (time: string, now: number): string => `${duration(now - Date.parse(time))} ago`;

/** How far a change is from the start of an alert: "11 min before", "1 h 20 min before", "at the same time". */
export function distance(time: number, start: number): string {
  const minutes = Math.round(Math.abs(start - time) / MINUTE);
  if (minutes === 0) return 'at the same time';
  const hours = Math.floor(minutes / 60);
  const length = [hours > 0 && `${hours} h`, minutes % 60 > 0 && `${minutes % 60} min`].filter(Boolean).join(' ');
  return `${length} ${time < start ? 'before' : 'after'}`;
}

/** Addresses in alerts come from other systems, so only plain web addresses with encryption become links. */
export function safeURL(url: string | undefined): string | undefined {
  if (!url) return undefined;
  try {
    const { protocol, username, password } = new URL(url);
    return protocol === 'https:' && !username && !password ? url : undefined;
  } catch {
    return undefined;
  }
}

const SEVERITIES: Record<Severity, { label: string; tone: Tone }> = {
  critical: { label: 'Critical', tone: 'bad' },
  warning: { label: 'Warning', tone: 'warn' },
  info: { label: 'Info', tone: 'info' },
  unknown: { label: 'No severity', tone: 'neutral' },
};

export const severityView = (severity: string): { label: string; tone: Tone } => own(SEVERITIES, severity) ?? { label: severity, tone: 'neutral' };

export function stateView({ state, severity, openedAt, endedAt, lastSeenAt }: Pick<Alert, 'state' | 'severity' | 'openedAt' | 'endedAt' | 'lastSeenAt'>, now: number): { label: string; tone: Tone; text: string } {
  const start = Date.parse(openedAt);
  switch (state) {
    case 'firing':
      return { label: 'Firing', tone: severity === 'critical' ? 'bad' : 'warn', text: `Firing for ${duration(now - start)}` };
    case 'resolved':
      return { label: 'Resolved', tone: 'good', text: `Resolved after ${duration(Date.parse(endedAt ?? lastSeenAt) - start)}` };
    case 'lost':
      return { label: 'No news', tone: 'neutral', text: `No news for ${duration(now - Date.parse(lastSeenAt))}, and nobody said that it is over` };
    default:
      return { label: state, tone: 'neutral', text: state };
  }
}

export function incidentView({ state, severity }: Pick<Schemas['Incident'], 'state' | 'severity'>): { label: string; tone: Tone } {
  if (state === 'firing') return { label: 'Open', tone: severity === 'critical' ? 'bad' : 'warn' };
  if (state === 'resolved') return { label: 'Resolved', tone: 'good' };
  if (state === 'unknown') return { label: 'Private, state unknown', tone: 'neutral' };
  return { label: state, tone: 'neutral' };
}

const SERVICES: Record<string, string> = {
  alertmanager: 'Alertmanager',
  grafana: 'Grafana',
  datadog: 'Datadog',
  pagerduty: 'PagerDuty',
  'incident-io': 'incident.io',
  incidentio: 'incident.io',
  opsgenie: 'Opsgenie',
  slack: 'Slack',
  teams: 'Microsoft Teams',
};

/** How a service writes its name. Those that a newer server may add keep their id. */
export const serviceName = (id: string): string => own(SERVICES, id) ?? id;

export const PERIODS = [
  { value: '1', label: 'Last 24 hours' },
  { value: '7', label: 'Last 7 days' },
  { value: '30', label: 'Last 30 days' },
  { value: '', label: 'Last 90 days' },
] as const;

/** Rounded to the hour, so that the same question is asked for a while. */
export function sinceDays(days: string, now: number): string | undefined {
  const period = PERIODS.find((p) => p.value === days);
  return period?.value ? new Date(Math.floor(now / HOUR) * HOUR - Number(period.value) * DAY).toISOString() : undefined;
}

export const STATES = [
  { value: 'firing', label: 'Firing' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'lost', label: 'No news' },
] as const;

export const SEVERITY_OPTIONS = (Object.keys(SEVERITIES) as Severity[]).map((value) => ({ value, label: SEVERITIES[value].label }));

type EvidenceStatus = Schemas['EvidenceStatus'];
export type EvidencePart = Schemas['EvidencePart'];

const EVIDENCE: Record<Exclude<EvidenceStatus, 'ready'>, { kind: StateKind; title: string; row: string }> = {
  pending: { kind: 'empty', title: 'Still being collected', row: 'Still being collected' },
  partial: { kind: 'partial', title: 'Some of it is missing', row: 'Some of it is missing' },
  off: { kind: 'off', title: 'Not set up', row: 'Not set up' },
  notAllowed: { kind: 'forbidden', title: 'Sartor lacks a permission to read it', row: 'Sartor may not read it' },
  notRecorded: { kind: 'notRecorded', title: 'Not recorded', row: 'Not recorded' },
  notSupported: { kind: 'off', title: "The source can't tell", row: "The source can't tell" },
  agentTooOld: { kind: 'outdated', title: 'The agent of this cluster needs an update', row: 'Needs a newer agent' },
  gone: { kind: 'notRecorded', title: "It isn't there any more", row: "Isn't there any more" },
  unavailable: { kind: 'away', title: "The source didn't answer", row: "The source didn't answer" },
  noWorkload: { kind: 'off', title: "Not collected, because the workload isn't known", row: 'No workload is known' },
};

/** Why a part of the evidence isn't all there; undefined when it is. A status that a newer server adds is never taken for "all is there". */
export const evidenceNote = ({ status }: Pick<EvidencePart, 'status'>): { kind: StateKind; title: string; row: string } | undefined =>
  status === 'ready' ? undefined : (own(EVIDENCE, status) ?? { kind: 'partial', title: `Not complete: ${status}`, row: 'Not complete' });

/** Whether the part has anything to show. */
export const hasEvidence = ({ status }: Pick<EvidencePart, 'status'>): boolean => status === 'ready' || status === 'partial';

const EARLY = 'all lines are from before it: ';

/**
 * Whether all lines of a container are from before the alert, because there were too many to read up to its start.
 * The API only says so in the message, which names the first few containers and counts the rest. Those are `possible`.
 */
export function onlyBefore(message: string | undefined, { pod, container, previous }: Pick<Schemas['ContainerLogs'], 'pod' | 'container' | 'previous'>): 'certain' | 'possible' | undefined {
  const start = message?.indexOf(EARLY) ?? -1;
  if (!message || start < 0) return undefined;
  const [named] = message.slice(start + EARLY.length).split('. ');
  const names = named.replace(/ and \d+ more$/, '');
  if (names.split(', ').includes(`${pod}/${container}${previous ? ' before its last restart' : ''}`)) return 'certain';
  return names === named ? undefined : 'possible';
}

/** What stands above the lines when some are missing or could be taken for others. */
export function logsNote({ status, message, items }: Schemas['AlertLogs']): { kind: StateKind; title: string } | undefined {
  const early = items.filter((log) => onlyBefore(message, log)).length;
  if (message?.includes(EARLY)) return { kind: 'partial', title: early > 0 && early === items.length ? 'These lines are from before the alert, not from when it started' : 'Some of these lines are only from before the alert' };
  if (status === 'partial' && items.length === 0) return { kind: 'partial', title: 'There are no lines to show' };
  return evidenceNote({ status });
}

const FIX_REASONS: Record<string, string> = {
  OOMKilled: 'The memory limit was too low: containers ran out of memory.',
  CPUThrottled: 'The CPU limit was too low: containers were slowed down.',
  PolicyForbids: 'A policy forbids it.',
  NoWriteBackPath: 'Nobody said where the values are in Git.',
};

export const fixReason = ({ reason, message }: Schemas['AlertFix']): string | undefined => message ?? (reason && (own(FIX_REASONS, reason) ?? reason));

/** What the server says when it can't work out fixes at all. */
export const knowsFixes = ({ state, reason }: Schemas['AlertFix']): boolean => !(state === 'notPossible' && reason === 'NotSupported');

export interface FixValue {
  container: string;
  label: string;
  from: string;
  to: string;
}

export function fixValues({ before = [], after = [] }: Schemas['AlertFix']): FixValue[] {
  return after.flatMap((next) => {
    const old = before.find((b) => b.name === next.name);
    return (['memory', 'cpu'] as const).flatMap((resource) =>
      (['requests', 'limits'] as const).flatMap((kind): FixValue[] => {
        const from = old?.[kind]?.[resource];
        const to = next[kind]?.[resource];
        if (from === to) return [];
        return [{ container: next.name, label: `${resource === 'cpu' ? 'CPU' : 'Memory'} ${kind === 'requests' ? 'request' : 'limit'}`, from: from ?? 'none', to: to ?? 'none' }];
      }),
    );
  });
}

export function costText({ difference, currency }: NonNullable<Schemas['AlertFix']['costPerMonth']>): string {
  if (difference === 0) return 'The same';
  return `${difference > 0 ? '+' : MINUS}${formatMoney(Math.abs(difference), currency)} per month`;
}

const MESSAGE_STATES: Record<Schemas['MessageState'], { label: string; tone: Tone }> = {
  pending: { label: 'Waiting', tone: 'info' },
  sent: { label: 'Sent', tone: 'good' },
  failed: { label: 'Not sent', tone: 'bad' },
};

export const messageView = (state: string): { label: string; tone: Tone } => own(MESSAGE_STATES, state) ?? { label: state, tone: 'neutral' };

export const alertPath = (id: string): string => `/alerts/${encodeURIComponent(id)}`;

/** "checkout-api, shop in prod-east" */
export function placeOf({ workload, cluster }: Pick<Alert, 'workload' | 'cluster'>): string {
  if (workload) return `${workload.name}, ${workload.namespace} in ${workload.cluster}`;
  return cluster ? `No workload found, in ${cluster}` : 'No workload and no cluster found';
}

const MAX_ATTENTION = 5;

/** The worst that fire, and how many more there are. */
export function alertAttention({ items, total }: Pick<Schemas['AlertList'], 'items' | 'total'>, now: number): AttentionItem[] {
  const rank = ({ severity }: Alert) => (severity === 'critical' ? 0 : 1);
  const worst = [...items].sort((a, b) => rank(a) - rank(b) || Date.parse(b.openedAt) - Date.parse(a.openedAt)).slice(0, MAX_ATTENTION);
  const shown = worst.map((a): AttentionItem => ({
    id: `alert:${a.id}`,
    title: a.title,
    text: `${placeOf(a)}. ${stateView(a, now).text}.`,
    tone: a.severity === 'critical' ? 'bad' : 'warn',
    since: Date.parse(a.openedAt),
    action: { label: 'Open the alert', to: alertPath(a.id) },
  }));
  const more = total - shown.length;
  return more > 0 ? [...shown, { id: 'alerts:more', title: `${pluralCount(more, 'more alert')} firing`, text: 'Only the most severe are listed here.', tone: 'warn', action: { label: 'Open all alerts', to: '/alerts?state=firing' } }] : shown;
}
