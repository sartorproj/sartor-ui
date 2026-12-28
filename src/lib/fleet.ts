import {
  FLEET_WINDOWS,
  type FleetQuery,
  type FleetReport,
  type FleetResource,
  type FleetScope,
  type FleetValues,
  type FleetWindow,
  type WorkloadSavingsRow,
} from './api';
import { formatAmount, formatCompactAmount, formatCount, isFiniteNumber, pluralCount } from './format';
import { niceScale } from './usageSeries';
import { isFilterableValue } from './workloadQuery';

export type FleetResourceName = 'cpu' | 'memory';
export const FLEET_RESOURCES: readonly FleetResourceName[] = ['cpu', 'memory'];
export const FLEET_RESOURCE_LABELS: Record<FleetResourceName, string> = { cpu: 'CPU', memory: 'Memory' };

export const FLEET_SERIES = ['requested', 'limits', 'usage'] as const;
export type FleetSeriesName = (typeof FLEET_SERIES)[number];
export const FLEET_SERIES_LABELS: Record<FleetSeriesName, string> = {
  requested: 'Requested',
  limits: 'Limits',
  usage: 'Average usage',
};

export const FLEET_SERIES_STYLE: Record<FleetSeriesName, { color: string; dash?: string }> = {
  requested: { color: 'var(--color-foreground)' },
  limits: { color: 'var(--color-warn)', dash: '3 3' },
  usage: { color: 'var(--color-chart-usage)' },
};

export const DEFAULT_FLEET_WINDOW: FleetWindow = '168h';
export const FLEET_WINDOW_OPTIONS = [
  { value: '168h', label: '7d' },
  { value: '336h', label: '14d' },
  { value: '720h', label: '30d' },
] as const;

const DAY = 86400;

/** The overview's filters, in the page URL under the names the server's query parameters use. */
export interface FleetViewState {
  window: FleetWindow;
  /** undefined until the user picks one. */
  scope?: FleetScope;
  clusters: string[];
  namespaces: string[];
}

function listParam(params: URLSearchParams, name: 'cluster' | 'namespace'): string[] {
  const values = params.getAll(name).flatMap((v) => v.split(',')).map((v) => v.trim());
  return [...new Set(values.filter((v) => isFilterableValue(name, v)))];
}

/** Reads the view from the URL; values the server would reject are dropped. */
export function parseFleetView(params: URLSearchParams): FleetViewState {
  const scope = params.get('scope');
  return {
    window: FLEET_WINDOWS.find((w) => w === params.get('window')) ?? DEFAULT_FLEET_WINDOW,
    scope: scope === 'managed' || scope === 'all' ? scope : undefined,
    clusters: listParam(params, 'cluster'),
    namespaces: listParam(params, 'namespace'),
  };
}

/** The URL form of a view; defaults are left out so links stay short. */
export function serializeFleetView(view: FleetViewState): URLSearchParams {
  const params = new URLSearchParams();
  if (view.window !== DEFAULT_FLEET_WINDOW) params.set('window', view.window);
  if (view.scope) params.set('scope', view.scope);
  for (const v of view.clusters) params.append('cluster', v);
  for (const v of view.namespaces) params.append('namespace', v);
  return params;
}

export function fleetQueryFor(view: FleetViewState, scope: FleetScope = view.scope ?? 'managed'): FleetQuery {
  return { window: view.window, scope, clusters: view.clusters, namespaces: view.namespaces };
}

const POLL_PARTIAL_MS = 1000;
const POLL_PARTIAL_SLOW_MS = 30_000;
const POLL_COMPLETE_MS = 5 * 60_000;
const FAST_POLLS = 30;

/**
 * A partial report is repeated right away, since the server keeps reading in
 * the background. It slows down when the window still is not complete after
 * many answers, so an overloaded metrics backend gets room.
 */
export function fleetRefetchInterval(report: Pick<FleetReport, 'partial'> | undefined, answers: number): number {
  if (!report?.partial) return POLL_COMPLETE_MS;
  return answers < FAST_POLLS ? POLL_PARTIAL_MS : POLL_PARTIAL_SLOW_MS;
}

function fillMissing(values: FleetValues, from: Map<number, number | null>, timestamps: number[]): FleetValues {
  return values.map((v, i) => v ?? from.get(timestamps[i]) ?? null);
}

/**
 * Keeps what the previous report of the same query already had where a
 * partial one is still null, so a refresh never takes data off the chart.
 */
export function keepLoadedSteps(previous: FleetReport | undefined, next: FleetReport): FleetReport {
  if (!previous || !next.partial) return next;
  const merged = { ...next };
  for (const name of FLEET_RESOURCES) {
    const before = previous[name];
    const after = next[name];
    if (!before || !after) continue;
    const resource: FleetResource = { ...after };
    for (const series of FLEET_SERIES) {
      resource[series] = fillMissing(after[series], new Map(previous.timestamps.map((t, i) => [t, before[series][i]])), next.timestamps);
    }
    merged[name] = resource;
  }
  return merged;
}

function hasDataAt(report: FleetReport, index: number): boolean {
  return FLEET_RESOURCES.some((r) => FLEET_SERIES.some((s) => isFiniteNumber(report[r]?.[s][index])));
}

export function hasFleetData(report: FleetReport): boolean {
  return report.timestamps.some((_, i) => hasDataAt(report, i));
}

export interface FleetProgress {
  days: number;
  loadedDays: number;
  /** Runs of steps without any value yet, as [from, to] in Unix seconds. */
  missing: Array<[number, number]>;
}

/** How much of the window a partial report has; undefined once it is complete. */
export function fleetProgress(report: FleetReport): FleetProgress | undefined {
  if (!report.partial || report.timestamps.length === 0) return undefined;
  const missing: Array<[number, number]> = [];
  let loaded = 0;
  report.timestamps.forEach((t, i) => {
    if (hasDataAt(report, i)) {
      loaded++;
      return;
    }
    const last = missing.at(-1);
    if (last && i > 0 && last[1] === report.timestamps[i - 1]) last[1] = t;
    else missing.push([t, t]);
  });
  const perDay = DAY / report.stepSeconds;
  return { days: Math.round(report.timestamps.length / perDay), loadedDays: Math.floor(loaded / perDay), missing };
}

export function lastValue(values: FleetValues | undefined): number | undefined {
  return values?.filter(isFiniteNumber).at(-1);
}

export interface FleetChange {
  first: number;
  firstAt: number;
  last: number;
  change: number;
  /** undefined when the first value is zero. */
  percent?: number;
}

/** From the first to the last step that has a value. */
export function fleetChange(timestamps: number[], values: FleetValues | undefined): FleetChange | undefined {
  if (!values) return undefined;
  const start = values.findIndex(isFiniteNumber);
  const first = values[start];
  const last = lastValue(values);
  if (!isFiniteNumber(first) || last === undefined) return undefined;
  return { first, firstAt: timestamps[start], last, change: last - first, percent: first > 0 ? ((last - first) / first) * 100 : undefined };
}

/** A display unit large enough to keep axis labels short. */
export interface FleetUnit {
  label: string;
  /** Cores or GiB in one display unit. */
  size: number;
}

export function fleetUnit(resource: FleetResourceName, max: number | undefined): FleetUnit {
  if (resource === 'cpu') return { label: 'cores', size: 1 };
  return (max ?? 0) >= 1024 ? { label: 'TiB', size: 1024 } : { label: 'GiB', size: 1 };
}

/** An amount in cores or GiB, e.g. "208 cores", "1.4 TiB". */
export function formatFleetAmount(resource: FleetResourceName, value: number | null | undefined, unit = fleetUnit(resource, Math.abs(value ?? 0))): string {
  return isFiniteNumber(value) ? `${formatAmount(value / unit.size)} ${unit.label}` : formatAmount(value);
}

export function formatFleetTick(value: number, unit: FleetUnit): string {
  const v = value / unit.size;
  return Math.abs(v) < 1e4 ? String(Number(v.toPrecision(6))) : formatCompactAmount(v);
}

export type FleetChartRow = { timestamp: number } & Record<FleetSeriesName, number | null>;

export function fleetChartRows(timestamps: number[], resource: FleetResource): FleetChartRow[] {
  return timestamps.map((timestamp, i) => ({ timestamp, requested: resource.requested[i], limits: resource.limits[i], usage: resource.usage[i] }));
}

export interface FleetScale {
  domain: [number, number];
  ticks: number[];
}

function extent(values: FleetValues): [number, number] | undefined {
  const finite = values.filter(isFiniteNumber);
  if (finite.length === 0) return undefined;
  return [finite.reduce((a, b) => Math.min(a, b)), finite.reduce((a, b) => Math.max(a, b))];
}

/** The largest value of the visible series. */
export function fleetMax(resource: FleetResource, visible: readonly FleetSeriesName[]): number {
  return Math.max(0, ...visible.map((s) => extent(resource[s])?.[1] ?? 0));
}

/** From zero over all visible series. */
export function fullScale(resource: FleetResource, visible: readonly FleetSeriesName[], unit: FleetUnit): FleetScale {
  return niceScale(fleetMax(resource, visible), unit.size, 4);
}

/**
 * Fitted to the requested total, so that a change that is small against a
 * large fleet is still easy to see. It usually does not start at zero.
 */
export function requestedScale(resource: FleetResource, unit: FleetUnit): FleetScale | undefined {
  const range = extent(resource.requested);
  if (!range) return undefined;
  const [lo, hi] = range.map((v) => v / unit.size);
  const pad = hi > lo ? (hi - lo) * 0.15 : Math.max(hi * 0.05, 0.001);
  const from = Math.max(0, lo - pad);
  const to = hi + pad;
  const rough = (to - from) / 4;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step = ([1, 2, 2.5, 5, 10].find((m) => m * magnitude >= rough) ?? 10) * magnitude;
  const start = Math.floor(from / step + 1e-9);
  const end = Math.ceil(to / step - 1e-9);
  const ticks = Array.from({ length: end - start + 1 }, (_, i) => Number(((start + i) * step).toPrecision(12)) * unit.size);
  return { domain: [ticks[0], ticks[ticks.length - 1]], ticks };
}

export function formatDay(seconds: number): string {
  return new Date(seconds * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function formatStep(seconds: number): string {
  const hours = Math.round(seconds / 3600);
  return hours === 1 ? 'hour' : `${hours} hours`;
}

/** What a reader has to know to read the totals right, in plain sentences. */
export function fleetNotes(report: FleetReport): string[] {
  const notes: string[] = [];
  const first = report.timestamps[0];
  if (report.dataFrom !== undefined && first !== undefined && report.dataFrom > first + report.stepSeconds) {
    notes.push(`Data starts ${formatDay(report.dataFrom)}: the metrics backend has nothing older for these workloads.`);
  }
  for (const name of FLEET_RESOURCES) {
    const n = report[name]?.containersWithoutLimit ?? 0;
    if (n > 0) {
      notes.push(
        `${pluralCount(n, 'running container')} ${n === 1 ? 'has' : 'have'} no ${name === 'cpu' ? 'CPU' : 'memory'} limit and ${n === 1 ? 'is' : 'are'} left out of Limits, which can be below Requested.`,
      );
    }
  }
  if (report.scope === 'managed') {
    const { notAnalyzed, invalidTarget } = report.excluded;
    if (notAnalyzed > 0) notes.push(`${pluralCount(notAnalyzed, 'Tailoring')} not included: no analysis yet.`);
    if (invalidTarget > 0) notes.push(`${pluralCount(invalidTarget, 'Tailoring')} not included: the target cannot be queried, for example because it names no cluster.`);
  }
  return notes;
}

/** "CPU limits, memory usage". */
export function fleetErrorTitle(errors: FleetReport['errors']): string {
  const names = errors.map((e) => {
    const resource = FLEET_RESOURCE_LABELS[e.resource as FleetResourceName] ?? e.resource;
    const series = FLEET_SERIES_LABELS[e.series as FleetSeriesName]?.toLowerCase() ?? e.series;
    return `${resource} ${series}`.trim();
  });
  return [...new Set(names)].join(', ');
}

export interface FleetFilterOptions {
  clusters: string[];
  namespaces: string[];
}

/** Clusters and namespaces of the Tailorings, plus the selected ones so they can be cleared. */
export function fleetFilterOptions(rows: WorkloadSavingsRow[], view: Pick<FleetViewState, 'clusters' | 'namespaces'>): FleetFilterOptions {
  const sorted = (values: string[]) => [...new Set(values)].sort((a, b) => a.localeCompare(b));
  const inCluster = view.clusters.length > 0 ? rows.filter((r) => view.clusters.includes(r.cluster)) : rows;
  return {
    clusters: sorted([...rows.map((r) => r.cluster).filter((v) => isFilterableValue('cluster', v)), ...view.clusters]),
    namespaces: sorted([...inCluster.map((r) => r.workloadNamespace).filter((v) => isFilterableValue('namespace', v)), ...view.namespaces]),
  };
}

export interface FleetMover {
  row: WorkloadSavingsRow;
  requested: number;
  recommended: number;
  /** recommended - requested. */
  change: number;
}

/** The workloads whose recommendation changes total requests the most, in either direction. */
export function topMovers(rows: WorkloadSavingsRow[], view: Pick<FleetViewState, 'clusters' | 'namespaces'>, resource: FleetResourceName, limit = 5): FleetMover[] {
  const movers: FleetMover[] = [];
  for (const row of rows) {
    if (!row.included || !row.tailoring) continue;
    if (view.clusters.length > 0 && !view.clusters.includes(row.cluster)) continue;
    if (view.namespaces.length > 0 && !view.namespaces.includes(row.workloadNamespace)) continue;
    const requested = resource === 'cpu' ? row.cpu?.totalRequestedCores : row.memory?.totalRequestedGiB;
    const net = resource === 'cpu' ? row.cpu?.netCores : row.memory?.netGiB;
    if (!isFiniteNumber(requested) || !isFiniteNumber(net) || net === 0) continue;
    movers.push({ row, requested, recommended: requested - net, change: -net });
  }
  return movers.sort((a, b) => Math.abs(b.change) - Math.abs(a.change)).slice(0, limit);
}

/** A text version of a chart for screen readers. */
export function fleetChartSummary(resource: FleetResourceName, timestamps: number[], values: FleetResource): string {
  const requested = fleetChange(timestamps, values.requested);
  const usage = lastValue(values.usage);
  const label = FLEET_RESOURCE_LABELS[resource];
  if (!requested) return `${label}: no requests recorded.`;
  const used = isFiniteNumber(usage) ? ` Average usage is now ${formatFleetAmount(resource, usage)}.` : '';
  return `${label} requested went from ${formatFleetAmount(resource, requested.first)} on ${formatDay(requested.firstAt)} to ${formatFleetAmount(resource, requested.last)} now.${used}`;
}

export const scopeLabel = (scope: FleetScope, workloads?: number): string =>
  scope === 'all' ? 'All workloads' : workloads === undefined ? 'Workloads with a Tailoring' : `Workloads with a Tailoring (${formatCount(workloads)})`;
