import {
  asList,
  asRecord,
  normalizeDiscoveryReport,
  normalizeTailoring,
  normalizeWorkloadRow,
  type AtelierSummary,
  type DiscoveryReport,
  type FitProfile,
  type Strategy,
  type Tailoring,
  type TailoringSummary,
  type WorkloadSavingsRow,
} from '../api';
import { workloadPath, type WorkloadRef } from '../paths';
import type { Schemas } from './client';

export const workloadRef = ({ cluster, namespace, group, kind, name, component }: WorkloadRef): WorkloadRef => ({ cluster, namespace, group, kind, name, component });

/** A workload as the Tailorings list shows it. */
export function workloadSummary(w: Schemas['Workload']): TailoringSummary {
  return {
    name: w.tailoring.name,
    namespace: w.tailoring.namespace,
    cluster: w.cluster,
    path: workloadPath(w),
    otherTailorings: w.otherTailorings,
    targetKind: w.kind,
    targetName: w.name,
    targetNamespace: w.namespace,
    targetComponent: w.component,
    fitProfile: w.fitProfile,
    paused: w.paused,
    targetFound: w.targetFound === true,
    lastAnalysis: w.lastAnalysis,
    containerCount: w.containers,
    readyCondition: w.ready?.status ?? '',
    notReadyReason: w.ready?.status === 'True' ? undefined : w.ready?.reason,
    notReadyMessage: w.ready?.status === 'True' ? undefined : w.ready?.message,
    prState: w.pullRequest?.state,
    prNumber: w.pullRequest?.number,
    prUrl: w.pullRequest?.url,
    gitProvider: w.pullRequest?.provider,
    gitOps: w.gitOps,
    analyzedCondition: w.analyzed?.status,
    analyzedReason: w.analyzed?.reason,
    analyzedMessage: w.analyzed?.message,
    nextAnalysisTime: w.nextAnalysis,
    consecutiveFailures: w.consecutiveFailures,
    autoscalerKinds: w.autoscalers,
    autoscalerConflicts: w.autoscalerConflicts,
    provisioning: w.provisioning,
    oomKills: w.signals?.oomKills,
    maxCpuThrottledPercent: w.signals?.maxCpuThrottledPercent,
    noCPULimit: w.signals?.noCpuLimit,
    signalsUnknown: w.signals?.incomplete,
    workloadPattern: w.profileFit?.pattern,
    recommendedStrategy: w.profileFit?.strategy,
    profileConfidence: w.profileFit?.confidence,
    profileMatchesActive: w.profileFit?.matchesActive,
    confidenceScore: w.confidence?.score,
    confidenceLevel: w.confidence?.level,
  };
}

/** A workload as the analytics count it. */
export function workloadRow(w: Schemas['Workload']): WorkloadSavingsRow {
  const row = normalizeWorkloadRow({
    ...w.savings,
    cluster: w.cluster,
    path: workloadPath(w),
    namespace: w.tailoring.namespace,
    tailoring: w.tailoring.name,
    workloadKind: w.kind,
    workloadName: w.component ? `${w.name}/${w.component}` : w.name,
    workloadNamespace: w.namespace,
    replicas: w.replicas,
    podSecondsPerDay: w.podSecondsPerDay,
    autoscalerKinds: w.autoscalers,
    autoscalerConflicts: w.autoscalerConflicts,
  });
  return { ...row, ref: workloadRef(w) };
}

/** The workload and its recommendation in the form of a Tailoring, which the detail page is made for. */
export function tailoringOf(w: Schemas['WorkloadDetail'], r: Schemas['Recommendation'], ownCluster?: string): Tailoring {
  return normalizeTailoring({
    metadata: w.tailoring,
    spec: {
      target: { kind: w.kind, name: w.name, namespace: w.namespace, component: w.component, cluster: w.cluster === ownCluster ? undefined : w.cluster },
      fitProfileRef: { name: w.fitProfile, namespace: w.fitProfileNamespace !== w.namespace ? w.fitProfileNamespace : undefined },
      paused: w.paused,
    },
    status: {
      conditions: w.conditions,
      provisioning: w.provisioning,
      profileRecommendation: w.profileRecommendation,
      autoscalers: w.autoscalerDetails,
      scaling: w.scaling,
      gitOps: w.gitOps,
      gitProvider: w.pullRequest?.provider,
      prState: w.pullRequest?.state,
      prNumber: w.pullRequest?.number,
      prUrl: w.pullRequest?.url,
      branchName: w.pullRequest?.branch,
      lastAnalysis: r.analyzedAt && {
        timestamp: r.analyzedAt,
        analysisWindow: r.analysisWindow,
        containers: r.containers,
        replicas: w.replicas,
        podSecondsPerDay: w.podSecondsPerDay,
        signals: w.containerSignals,
        confidence: r.confidence,
        explanation: r.explanation,
      },
    },
  });
}

/** A change as in status.changes of a Tailoring, which changeHistory() reads. */
export function changeRecord(c: Schemas['Change']): Record<string, unknown> {
  return { ...c, prNumber: c.number, prUrl: c.url, mergeCommitSHA: c.mergeCommit };
}

/**
 * Adds what the API v2 doesn't have yet from the Tailoring as the API v1
 * returns it: measured percentiles, the windows behind the confidence, the runs
 * of a job, how the FitProfile is chosen, and the signals before a merge.
 */
export function withV1Details(t: Tailoring, v1: Tailoring | undefined, ownCluster?: string): Tailoring {
  if (!v1) return t;
  const [now, then] = [t.spec.target, v1.spec.target];
  const sameCluster = (now.cluster || ownCluster) === (then.cluster || ownCluster);
  const [analysis, before] = [asRecord(t.status.lastAnalysis), asRecord(v1.status.lastAnalysis)];
  // Another cluster can have a Tailoring of the same name, and there can be a newer analysis.
  if (!sameCluster || now.kind !== then.kind || now.name !== then.name || Date.parse(String(analysis.timestamp)) !== Date.parse(String(before.timestamp))) return t;
  const measured = new Map(v1.status.lastAnalysis?.containers?.map((c) => [c.name, c]));
  return {
    ...t,
    spec: { ...v1.spec, target: now, paused: t.spec.paused },
    status: {
      ...t.status,
      lastAnalysis: t.status.lastAnalysis && {
        ...before,
        ...t.status.lastAnalysis,
        ...(analysis.confidence ? { confidence: { ...asRecord(before.confidence), ...asRecord(analysis.confidence) } } : {}),
        containers: t.status.lastAnalysis.containers?.map((c) => {
          const { p95CPU, p99CPU, p95Memory, p99Memory } = measured.get(c.name) ?? {};
          return { ...c, p95CPU, p99CPU, p95Memory, p99Memory };
        }),
      },
    },
  } as Tailoring;
}

/** The changes with the signals before the merge, which only the Tailoring has. */
export function changesWithBaseline(changes: Array<Record<string, unknown>>, v1: Tailoring | undefined): Array<Record<string, unknown>> {
  const recorded = new Map(asList(asRecord(v1?.status).changes).map(asRecord).map((c) => [`${c.prUrl}#${c.prNumber}`, c]));
  return changes.map((c) => {
    const { baseline, baselineWindow } = recorded.get(`${c.prUrl}#${c.prNumber}`) ?? {};
    return { ...c, baseline, baselineWindow };
  });
}

/** The scan of a cluster with the workloads and skipped ones the API v2 sent, in the form the Discovery page is made for. */
export function discoveryReport(item: Schemas['ClusterDiscovery'], workloads: Schemas['DiscoveredWorkload'][] = [], skipped: Schemas['SkippedWorkload'][] = []): DiscoveryReport {
  const report = normalizeDiscoveryReport({
    generatedAt: item.generatedAt,
    cluster: item.cluster,
    window: item.window,
    comparisonWindow: item.comparisonWindow,
    partial: item.partial === true,
    metricsSource: item.metricsSource,
    totals: item.totals,
    pricing: item.pricing,
    warnings: item.warnings,
    gpu: item.gpu,
    workloads: workloads.map((w) => ({
      namespace: w.namespace,
      kind: w.kind,
      name: w.name,
      replicas: w.replicas,
      podSecondsPerDay: w.podSecondsPerDay,
      provisioning: w.provisioning,
      protected: w.protected,
      message: w.message ?? w.reason,
      notes: w.notes,
      containers: w.containers,
      signals: w.signals,
      confidence: w.confidence,
      ...w.savings,
    })),
    skipped: skipped.map((s) => ({ ...s.workload, reason: s.reason, message: s.message })),
  });
  return {
    ...report,
    failedAt: item.failedAt,
    workloads: report.workloads.map((w, i) => ({
      ...w,
      cluster: workloads[i]?.cluster ?? item.cluster,
      group: workloads[i]?.group,
      component: workloads[i]?.component,
      tailoringRef: workloads[i]?.tailoring,
    })),
    skipped: report.skipped.map((s, i) => ({ ...s, cluster: skipped[i]?.workload.cluster })),
  };
}

/** A Fit Profile as the pages that read the API v1 one are made for. */
export function fitProfile(f: Schemas['FitProfile']): FitProfile {
  return {
    metadata: { name: f.name, namespace: f.namespace, creationTimestamp: f.createdAt, labels: f.labels },
    spec: {
      strategy: f.strategy,
      displayName: f.displayName,
      description: f.description,
      parameters: f.parameters as FitProfile['spec']['parameters'],
      priority: f.priority,
      labels: f.labels,
      safetyRailsOverride: f.safetyRails,
    },
    status: {
      strategyValid: f.validation?.strategyValid,
      parametersValid: f.validation?.parametersValid,
      validationMessage: f.validation?.message,
      usageCount: f.workloads,
      lastValidated: f.validation?.checkedAt,
    },
  };
}

/** A strategy as the YAML generator reads it. */
export function strategy(s: Schemas['Strategy']): Strategy {
  return { name: s.name, displayName: s.displayName, description: s.description, parametersSchema: s.parametersSchema, exampleParameters: s.exampleParameters };
}

/** The settings as the Atelier page reads them; the count comes from the workloads, which the settings do not name. */
export function atelierSummary(s: Schemas['Settings'], managedTailorings = 0): AtelierSummary {
  const prometheus = s.metricsSource.type === 'prometheus';
  return {
    name: s.name,
    metricsSource: { type: s.metricsSource.type, url: s.metricsSource.url, connected: s.metricsSource.connected, message: s.metricsSource.message, preset: s.metricsSource.preset },
    prometheusUrl: prometheus ? s.metricsSource.url : '',
    prometheusConnected: prometheus && s.metricsSource.connected,
    gitProviderType: s.gitProvider.type,
    gitProviderConnected: s.gitProvider.connected,
    gitProviderReason: s.gitProvider.reason,
    gitProviderMessage: s.gitProvider.message,
    argoCDEnabled: s.argoCD.enabled,
    argoCDConnected: s.argoCD.connected === true,
    fluxEnabled: s.flux.enabled,
    openCostEnabled: s.openCost.enabled,
    openCostConnected: s.openCost.connected === true,
    openCostUrl: s.openCost.url,
    managedTailorings,
    batchMode: false,
  };
}
