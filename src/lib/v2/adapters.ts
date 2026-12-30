import { asList, asRecord, normalizeTailoring, normalizeWorkloadRow, type Tailoring, type TailoringSummary, type WorkloadSavingsRow } from '../api';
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
      fitProfileRef: { name: w.fitProfile },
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
