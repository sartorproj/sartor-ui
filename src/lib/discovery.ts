import type { DiscoveryReport, DiscoveryWorkload, TailoringSummary } from './api';
import { tailoringPath, workloadPath } from './paths';
import { recommendationConfidence, type ConfidenceView } from './confidence';
import { pluralCount } from './format';
import { containerSignals, sizingSummary, type ContainerSignals, type SizingSummary } from './provisioning';
import { formatResource, memoryUnitFor } from './resourceUnits';
import { containerResources, FIELDS, windowText, type ResourceField } from './tailoringDetail';

/** The report format this page was written for. */
const SCHEMA_VERSION = 1;

export interface DiscoveryRow {
  key: string;
  workload: DiscoveryWorkload;
  sizing?: SizingSummary;
  signals: ContainerSignals[];
  confidence?: ConfidenceView;
  /** What the low confidence keeps out of the totals; undefined when everything counts. */
  notCounted?: 'all' | 'decreases';
  /** Path of the Tailoring that targets the workload; undefined when none is known. */
  tailoring?: string;
  cluster: string;
}

export const DISCOVERY_VIEWS = [
  { value: 'all', label: 'All', matches: () => true },
  { value: 'under', label: 'Under-provisioned', matches: (r: DiscoveryRow) => r.workload.provisioning === 'underProvisioned' },
  { value: 'lowConfidence', label: 'Low confidence', matches: (r: DiscoveryRow) => r.confidence?.held === true },
  { value: 'signalsUnknown', label: 'Signals unknown', matches: (r: DiscoveryRow) => r.sizing?.unknown !== undefined },
  { value: 'untailored', label: 'No Tailoring', matches: (r: DiscoveryRow) => r.tailoring === undefined },
] as const;

export type DiscoveryView = (typeof DISCOVERY_VIEWS)[number]['value'];

const targetKey = (kind: string, namespace: string, name: string) => `${kind.toLowerCase()}/${namespace}/${name}`;

/** The signals of all containers as the Tailoring list has them: undefined when no container has the value. */
function summarizeSignals(signals: ContainerSignals[]) {
  const kills = signals.flatMap((s) => s.oomKills ?? []);
  const throttled = signals.flatMap((s) => s.throttledPercent ?? []);
  return {
    oomKills: kills.length > 0 ? kills.reduce((sum, n) => sum + n, 0) : undefined,
    maxCpuThrottledPercent: throttled.length > 0 ? Math.max(...throttled) : undefined,
    noCPULimit: signals.length > 0 && signals.every((s) => s.noCPULimit),
    signalsUnknown: signals.some((s) => s.oomKills === undefined || (s.throttledPercent === undefined && !s.noCPULimit)),
  };
}

function notCounted({ cost, cpuCores, memoryGiB }: DiscoveryWorkload, confidence: ConfidenceView | undefined): DiscoveryRow['notCounted'] {
  if (!confidence?.held) return undefined;
  const shrinks = cpuCores > 0 || memoryGiB > 0 || (cost?.reclaimablePerMonth ?? 0) > 0;
  const grows = cpuCores < 0 || memoryGiB < 0 || (cost?.increasePerMonth ?? 0) > 0;
  if (!shrinks) return undefined;
  return grows ? 'decreases' : 'all';
}

export function discoveryRows(report: DiscoveryReport, tailorings: TailoringSummary[] = []): DiscoveryRow[] {
  const byTarget = new Map(tailorings.map((t) => [targetKey(t.targetKind, t.targetNamespace || t.namespace, t.targetName), t.path ?? tailoringPath(t.namespace, t.name, t.cluster)]));
  return report.workloads.map((workload) => {
    const signals = containerSignals(workload) ?? [];
    const confidence = recommendationConfidence(workload);
    const cluster = workload.cluster ?? report.cluster;
    const base = targetKey(workload.kind, workload.namespace, workload.name);
    const key = cluster ? `${cluster}\0${base}` : base;
    return {
      key,
      workload,
      signals,
      sizing: sizingSummary({ provisioning: workload.provisioning, ...summarizeSignals(signals) }),
      confidence,
      notCounted: notCounted(workload, confidence),
      cluster,
      tailoring:
        workload.tailoringRef && workload.cluster
          ? workloadPath({ cluster: workload.cluster, namespace: workload.namespace, group: workload.group, kind: workload.kind, name: workload.name, component: workload.component })
          : byTarget.get(base),
    };
  });
}

export function filterRows(rows: DiscoveryRow[], view: DiscoveryView, search: string): DiscoveryRow[] {
  const { matches } = DISCOVERY_VIEWS.find((v) => v.value === view)!;
  const wanted = search.trim().toLowerCase();
  return rows.filter((r) => matches(r) && `${r.workload.namespace}/${r.workload.name} ${r.workload.kind} ${r.cluster}`.toLowerCase().includes(wanted));
}

export interface ContainerSizes {
  name: string;
  values: Array<{ field: ResourceField; label: string; current: string; recommended: string }>;
}

/** Current and recommended values of one pod. */
export function containerSizes(workload: DiscoveryWorkload): ContainerSizes[] {
  return containerResources(workload).map((c) => ({
    name: c.name,
    values: (Object.keys(FIELDS) as ResourceField[]).flatMap((field) => {
      const { resource, label } = FIELDS[field];
      const [current, recommended] = [c.current[field], c.recommended[field]];
      if (current === undefined && recommended === undefined) return [];
      const unit = resource === 'memory' ? memoryUnitFor(current, recommended) : undefined;
      return {
        field,
        label,
        current: current === undefined ? 'none set' : formatResource(resource, current, unit),
        recommended: recommended === undefined ? 'not recommended' : formatResource(resource, recommended, unit),
      };
    }),
  }));
}

const SKIP_REASONS: Record<string, { label: string; missing?: boolean }> = {
  noMetrics: { label: 'No usage data' },
  scaledToZero: { label: 'Scaled to zero' },
  suspended: { label: 'Suspended' },
  timeout: { label: 'Not scanned in time', missing: true },
  failed: { label: 'Failed', missing: true },
};

/** missing: the workload would be part of a complete report. */
export function skipReason(reason: string): { label: string; missing?: boolean } {
  return Object.hasOwn(SKIP_REASONS, reason) ? SKIP_REASONS[reason] : { label: reason };
}

/** What makes the whole report less reliable, for the top of the page. */
export function reportWarnings(report: DiscoveryReport): string[] {
  const missing = report.skipped.filter((s) => skipReason(s.reason).missing).length;
  return [
    ...(report.partial
      ? [`This report is not complete: ${missing > 0 ? pluralCount(missing, 'workload') : 'some workloads'} could not be analyzed because the time ran out or a query failed. The totals only cover the rest.`]
      : []),
    ...(report.schemaVersion > SCHEMA_VERSION ? ['The server sends a newer report format than this page knows, so some figures can be missing or wrong. Update Sartor UI.'] : []),
    ...report.warnings,
  ];
}

/** "Usage of the last 7 days from Atelier default, compared with the last 30 days." */
export function usageText({ window, comparisonWindow, metricsSource }: DiscoveryReport): string {
  const windowLabel = windowText(window);
  const compared = windowText(comparisonWindow);
  return `Usage${windowLabel ? ` of the ${windowLabel}` : ''}${metricsSource ? ` from ${metricsSource}` : ''}${compared ? `, compared with the ${compared}` : ''}.`;
}
