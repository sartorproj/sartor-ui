import { ACTOR, amountsOf, identity, PRICING, randomNumbers, REPOSITORY, resources } from '../fleet.ts';
import { problem, type MockContext, type MockRoute, type Schemas } from '../types.ts';

const WORKLOAD = '/clusters/:cluster/namespaces/:namespace/workloads/:kind/:name';

export const picked = ({ query }: MockContext) => {
  const clusters = query.getAll('cluster');
  return (cluster: string) => clusters.length === 0 || clusters.includes(cluster);
};

const findWorkload = ({ fleet, params }: MockContext) =>
  fleet.workloads.find((w) => w.cluster === params.cluster && w.namespace === params.namespace && w.kind === params.kind && w.name === params.name);

/** An answer about a workload, or a 404. */
const ofWorkload = (path: string, answer: (workload: Schemas['Workload'], context: MockContext) => object): MockRoute => ({
  path: WORKLOAD + path,
  answer: (context) => {
    const workload = findWorkload(context);
    return workload ? answer(workload, context) : problem(404, 'not_found', 'There is no such workload');
  },
});

const sizesOf = ({ savings: { cpu, memory } }: Schemas['Workload']) => ({
  cores: cpu?.currentPerPodCores ?? 1,
  newCores: cpu?.recommendedPerPodCores ?? 1,
  gib: memory?.currentPerPodGiB ?? 1,
  newGib: memory?.recommendedPerPodGiB ?? 1,
});

const writeBackOf = (w: Schemas['Workload']): Schemas['WriteBack'] => ({ repository: REPOSITORY, path: `apps/${w.name}/values.yaml`, type: 'helm' });

export function serverInfo({ scenario }: MockContext): Schemas['ServerInfo'] {
  const reason = 'The server runs without a database';
  return {
    version: '0.5.0',
    cluster: scenario.clusters[0],
    database: scenario.database,
    missing: scenario.database === 'none' ? ['policies', 'agents', 'auditEvents', 'consolidation'].map((feature) => ({ feature, reason })) : [],
    problems: scenario.problems ?? [],
    caller: scenario.caller,
  };
}

function workloadList(context: MockContext): Schemas['WorkloadList'] {
  const { fleet, query } = context;
  const inCluster = picked(context);
  const search = query.get('search')?.toLowerCase() ?? '';
  const directions = query.getAll('direction');
  const items = fleet.workloads.filter((w) => inCluster(w.cluster) && w.name.includes(search) && (directions.length === 0 || directions.includes(w.savings.direction ?? '')));
  return { items, total: items.length, totals: amountsOf(items), pricing: PRICING };
}

function workloadDetail(w: Schemas['Workload'], { ago }: MockContext): Schemas['WorkloadDetail'] {
  return {
    ...w,
    conditions: [{ type: 'Ready', status: w.ready!.status, reason: w.ready!.reason!, message: w.ready!.message ?? '', lastTransitionTime: ago(30) }],
    autoscalerDetails: w.autoscalers.map((kind) => ({ kind: kind === 'HPA' ? 'HorizontalPodAutoscaler' : 'ScaledObject', name: w.name })),
    containerSignals: [{ name: 'app', cpuThrottledPercent: w.signals?.maxCpuThrottledPercent, oomKills: w.signals?.oomKills, restarts: w.signals?.oomKills }],
    pricing: PRICING,
    writeBack: writeBackOf(w),
  };
}

function recommendation(w: Schemas['Workload'], { ago }: MockContext): Schemas['Recommendation'] {
  const { cores, newCores, gib, newGib } = sizesOf(w);
  return {
    workload: identity(w),
    tailoring: w.tailoring,
    analyzedAt: ago(1),
    analysisWindow: '168h0m0s',
    strategy: 'percentile',
    containers: [{ name: 'app', current: { requests: resources(cores, gib), limits: resources(cores * 2, gib) }, recommended: { requests: resources(newCores, newGib), limits: resources(newCores * 2, newGib) } }],
    estimatedSaving: { replicas: w.replicas, cpuCores: w.savings.cpu?.netCores, memoryGiB: w.savings.memory?.netGiB },
    reason: 'P95 of the busiest pod over 7 days, plus 20%.',
    confidence: {
      score: 84,
      level: 'high',
      reasons: [
        { code: 'window', message: '7 days of data without gaps', impact: 20 },
        { code: 'variance', message: 'Usage varies by 38% from day to day', impact: -10 },
      ],
    },
    usage: [{ name: 'app', p95CPU: '310m', p99CPU: '420m', p95Memory: '900Mi', p99Memory: '1010Mi' }],
    applicable: true,
  };
}

function usage(w: Schemas['Workload'], { fleet, query }: MockContext): Schemas['UsageSeries'] {
  const memory = query.get('resource') === 'memory';
  const { newCores, newGib } = sizesOf(w);
  const usual = memory ? newGib * 1024 ** 3 : newCores;
  const random = randomNumbers(11);
  const start = Math.floor(fleet.now / 3_600_000) * 3600 - 168 * 3600;
  const hours = Array.from({ length: 168 }, (_, i) => start + i * 3600);
  return {
    aggregation: query.get('aggregation') ?? 'max',
    resourceType: memory ? 'memory' : 'cpu',
    unit: memory ? 'bytes' : 'cores',
    stepSeconds: 3600,
    points: hours.map((timestamp, i) => ({ timestamp, value: +(usual * (0.6 + 0.2 * Math.sin((i / 24) * 2 * Math.PI) + 0.08 * random())).toPrecision(5) })),
    podCount: hours.map((timestamp) => ({ timestamp, value: w.replicas ?? 1 })),
  };
}

function effectiveSettings(w: Schemas['Workload']): Schemas['EffectiveSettings'] {
  const from = (name: string, value: unknown, policy: string): Schemas['EffectiveSetting'] => ({ name, value, source: { type: 'policy', name: policy }, overrode: [] });
  return {
    workload: identity(w),
    tailoring: w.tailoring,
    policies: [
      { name: 'production-guardrails', priority: 200, mode: 'write' },
      { name: 'defaults', priority: 10, mode: 'write' },
    ],
    writes: { enabled: true, blockedBy: [], writeBack: writeBackOf(w) },
    settings: [from('analysisWindow', '168h', 'defaults'), from('strategy', 'percentile', 'defaults')],
    guardrails: [from('minCPU', '100m', 'production-guardrails')],
  };
}

function changeList(context: MockContext): Schemas['ChangeList'] {
  const { fleet, query } = context;
  const inCluster = picked(context);
  const phases = query.getAll('phase');
  const approvals = query.getAll('approval');
  const name = query.get('name');
  const mine = fleet.changes.filter((c) => inCluster(c.workload.cluster) && (!name || c.workload.name === name));
  const wanted = (c: Schemas['Change']) => {
    if (approvals.length > 0) return c.phase === 'proposed' && approvals.includes(c.approval?.state ?? '') && (phases.length === 0 || phases.includes(c.phase));
    return phases.length === 0 ? c.phase !== 'proposed' : phases.includes('all') || phases.includes(c.phase);
  };
  const items = mine.filter(wanted);
  const counts: Record<string, number> = {};
  for (const { phase } of approvals.length > 0 ? items : mine) counts[phase] = (counts[phase] ?? 0) + 1;
  return { items, total: items.length, phases: counts };
}

function changeDetail({ fleet, params }: MockContext): object {
  const change = fleet.changes.find((c) => c.id === params.change);
  if (!change) return problem(404, 'not_found', 'There is no such change');
  const sartor: Schemas['AuditActor'] = { kind: 'system', name: 'Sartor' };
  const events: Schemas['ChangeEvent'][] = [{ time: change.createdAt, phase: change.approval ? 'proposed' : 'opened', actor: sartor }];
  if (change.mergedAt) events.push({ time: change.mergedAt, phase: 'merged', actor: sartor });
  if (change.rolledOutAt) events.push({ time: change.rolledOutAt, phase: 'rolledOut', actor: sartor });
  return { ...change, events } satisfies Schemas['ChangeDetail'];
}

function overrides({ fleet, ago }: MockContext): Schemas['OverrideList'] {
  const [workload] = fleet.workloads.filter((w) => w.name === 'pricing-worker');
  return { items: workload ? [{ workload: identity(workload), reason: 'Load test this week', paused: true, settings: {}, revision: 2, createdAt: ago(70), updatedAt: ago(20), createdBy: ACTOR, updatedBy: ACTOR }] : [] };
}

export const fleetRoutes: MockRoute[] = [
  { path: '/server-info', answer: serverInfo },
  { path: '/clusters', answer: ({ fleet }) => ({ items: fleet.clusters }) satisfies Schemas['ClusterList'] },
  { path: '/workloads', answer: workloadList },
  ofWorkload('', workloadDetail),
  ofWorkload('/recommendation', recommendation),
  ofWorkload('/metrics', usage),
  ofWorkload('/forecast', () => ({ history: [], forecast: [], level: 0.9, model: 'none', sampleInterval: '1h', fallbackReason: 'there is not enough history.' }) satisfies Schemas['Forecast']),
  ofWorkload('/effective-settings', effectiveSettings),
  ofWorkload('/override', () => problem(404, 'not_found', 'The workload has no override')),
  { path: '/changes', answer: changeList },
  { path: '/changes/:change', answer: changeDetail },
  { path: '/overrides', answer: overrides },
];
