import { amountsOf, costOf, identity, NAMESPACES, PRICING, randomNumbers } from '../fleet.ts';
import { problem, type MockContext, type MockRoute, type Schemas } from '../types.ts';
import { picked } from './fleet.ts';

const HOURS = 168;

const visible = (context: MockContext) => {
  const inCluster = picked(context);
  return context.fleet.workloads.filter((w) => inCluster(w.cluster));
};

function counts(workloads: Schemas['Workload'][]): Schemas['SavingsCounts'] {
  const included = workloads.filter((w) => w.savings.included).length;
  return { total: workloads.length, included, skippedNoAnalysis: workloads.length - included, skippedTargetNotFound: 0, skippedNoReplicas: 0, skippedNoCurrentRequest: 0 };
}

function savings(context: MockContext): Schemas['Savings'] {
  const all = visible(context);
  const clusters = [...new Set(all.map((w) => w.cluster))];
  const group = (workloads: Schemas['Workload'][]) => ({ tailorings: workloads.length, ...amountsOf(workloads) });
  return {
    totals: amountsOf(all),
    byCluster: clusters.map((cluster) => ({ cluster, ...group(all.filter((w) => w.cluster === cluster)) })),
    byNamespace: clusters.flatMap((cluster) => NAMESPACES.map((namespace) => ({ cluster, namespace, ...group(all.filter((w) => w.cluster === cluster && w.namespace === namespace)) }))),
    tailorings: counts(all),
    pricing: PRICING,
  };
}

const VERIFICATION: Partial<Record<Schemas['ChangePhase'], string>> = { merged: 'AwaitingRollout', rolledOut: 'Observing', verified: 'Verified', regressed: 'Regressed', inconclusive: 'Inconclusive' };

function verifiedSavings({ fleet }: MockContext): Schemas['VerifiedSavings'] {
  const merged = fleet.changes.filter((c) => c.mergedAt);
  const count = (phase: Schemas['ChangePhase']) => merged.filter((c) => c.phase === phase).length;
  const verified = count('verified');
  return {
    totals: { cpuCores: verified * 6.1, memoryGiB: verified * 13.5, cost: { netPerMonth: verified * 179.5 } },
    pricing: PRICING,
    counts: { awaitingRollout: count('merged'), observing: count('rolledOut'), verified, regressed: count('regressed'), inconclusive: count('inconclusive') },
    changes: merged.map(({ workload, phase, number, url, mergedAt, rolledOutAt }) => ({
      cluster: workload.cluster,
      namespace: workload.namespace,
      tailoring: workload.name,
      workload,
      provider: 'github',
      prNumber: number!,
      prUrl: url,
      phase: VERIFICATION[phase]!,
      mergedAt,
      rolledOutAt,
      cpuCores: 6.1,
      memoryGiB: 13.5,
    })),
  };
}

function fleetTrend(context: MockContext): Schemas['Fleet'] {
  const { fleet, query, ago } = context;
  const workloads = visible(context);
  const share = workloads.length / 51;
  const random = randomNumbers(3);
  const line = (base: number, swing: number) =>
    Array.from({ length: HOURS }, (_, i) => +(share * (base + swing * Math.sin((i / 24) * 2 * Math.PI) + random() * swing * 0.3)).toFixed(2));
  // Requests go down where Sartor merged changes.
  const requested = (base: number) => line(base, 0.3).map((v, i) => +(i > HOURS * 0.6 ? v * 0.86 : v).toFixed(2));
  const resource = (base: number): Schemas['FleetResource'] => ({ requested: requested(base), limits: line(base * 1.7, 0.3), usage: line(base * 0.38, base * 0.08), recommended: line(base * 0.55, 0.3), containersWithoutLimit: 6 });
  const end = Math.floor(fleet.now / 3_600_000) * 3600;
  return {
    scope: query.get('scope') ?? 'managed',
    workloads: workloads.length,
    window: `${HOURS}h`,
    step: '1h',
    supported: true,
    partial: false,
    timestamps: Array.from({ length: HOURS }, (_, i) => end - (HOURS - 1 - i) * 3600),
    ...(workloads.length > 0 && { cpu: resource(320), memory: resource(740) }),
    events: fleet.changes
      .filter((c) => c.mergedAt)
      .slice(0, 8)
      .map(({ workload, number, url }, i) => ({ time: ago(10 + i * 18), type: 'merged', provider: 'github', number: number!, url, cluster: workload.cluster, namespace: workload.namespace, tailoring: workload.name, workload, cpuCores: -2.4, memoryGiB: -4, verification: 'Verified' })),
    savings: { cpuCores: line(40, 1), memoryGiB: line(90, 2), costPerMonth: line(1200, 20), basis: 'verified', pricing: PRICING },
  };
}

function discovery({ fleet, ago, scenario }: MockContext): Schemas['Discovery'] {
  if (scenario.found) {
    const none = { workloads: 0, cpuCores: 0, memoryGiB: 0 };
    const totals = { ...scenario.found, underProvisioned: 1, protected: 0, signalsUnknown: 1, cpuCores: 0.4, memoryGiB: 1.2, requestedCpuCores: 2, requestedMemoryGiB: 4, lowConfidence: none };
    return { items: scenario.clusters.map((cluster) => ({ cluster, state: 'ready', generatedAt: ago(0.02), window: '168h', metricsSource: 'Atelier default', partial: false, totals, pricing: { note: 'the Atelier sets no spec.pricing to get cost figures from' } })) };
  }
  if (scenario.empty) return { items: scenario.clusters.map((cluster) => ({ cluster, state: 'pending' })) };
  return {
    items: fleet.clusters.map(({ name }) => ({
      cluster: name,
      state: 'ready',
      generatedAt: ago(4),
      window: '168h',
      totals: { workloads: 41, analyzed: 38, underProvisioned: 6, protected: 2, signalsUnknown: 1, cpuCores: 38, memoryGiB: 80, requestedCpuCores: 120, requestedMemoryGiB: 300, cost: costOf(38, 80), lowConfidence: { workloads: 3, cpuCores: 2, memoryGiB: 4, cost: costOf(2, 4) } },
      pricing: PRICING,
    })),
  };
}

function discoveredWorkloads(context: MockContext): Schemas['DiscoveredWorkloadList'] {
  const items = visible(context).map(
    (w): Schemas['DiscoveredWorkload'] => ({
      ...identity(w),
      tailoring: w.tailoring,
      replicas: w.replicas ?? 1,
      containers: [{ name: 'app', current: { requests: { cpu: '1', memory: '2Gi' } }, recommended: { requests: { cpu: '400m', memory: '1Gi' } } }],
      provisioning: w.provisioning ?? 'unknown',
      protected: false,
      confidence: { score: 80, level: 'high' },
      savings: { cpuCores: w.savings.cpu?.netCores ?? 0, memoryGiB: w.savings.memory?.netGiB ?? 0, requestedCpuCores: w.savings.cpu?.totalRequestedCores ?? 1, requestedMemoryGiB: w.savings.memory?.totalRequestedGiB ?? 1, cost: w.savings.cost },
      notes: [],
    }),
  );
  return { items, total: items.length };
}

/** OpenCost knows nothing of the clusters of a key. */
const forAllClusters = (answer: (context: MockContext) => object) => (context: MockContext) =>
  context.scenario.caller.clusters ? problem(403, 'forbidden', 'Keys that are limited to clusters cannot read the costs') : answer(context);

function costs({ query }: MockContext): Schemas['Costs'] {
  const amounts = (total: number): Schemas['CostAmounts'] => ({ total, cpu: total * 0.5, memory: total * 0.3, gpu: 0, storage: total * 0.1, network: total * 0.05, loadBalancer: total * 0.05, shared: 0, external: 0, cpuCores: total / 10, memoryGiB: total / 4, efficiency: 0.42, cpuEfficiency: 0.38, memoryEfficiency: 0.49 });
  return { window: query.get('window') ?? '7d', totals: amounts(4600), items: NAMESPACES.map((name, i) => ({ name, namespace: name, costs: amounts(1500 - i * 290) })) };
}

const currentCosts = (): Schemas['CurrentCosts'] => ({
  hourly: { total: 24.6, cpu: 13, memory: 7, gpu: 0, storage: 3, loadBalancer: 1, management: 0.6 },
  perMonth: 17958,
  capacity: { cpuCores: 420, memoryGiB: 1600 },
  allocatable: { cpuCores: 400, memoryGiB: 1500 },
  allocated: { cpuCores: 320, memoryGiB: 940 },
  pods: 412,
  containers: 690,
  nodes: Array.from({ length: 8 }, (_, i) => ({ name: `node-${i}`, hourly: 3, capacity: { cpuCores: 48, memoryGiB: 192 } })),
  namespaces: NAMESPACES.map((name, i) => ({ name, hourly: 9 - i * 1.6, allocated: { cpuCores: 90 - i * 12, memoryGiB: 200 - i * 20 } })),
  topCPU: [],
  topMemory: [],
});

export const savingsRoutes: MockRoute[] = [
  { path: '/analytics/savings', answer: savings },
  { path: '/analytics/top-gains', answer: (context) => ({ limit: 5, byCPU: [], byMemory: [], tailorings: counts(visible(context)) }) satisfies Schemas['TopGains'] },
  { path: '/analytics/verified-savings', answer: verifiedSavings },
  { path: '/analytics/fleet', answer: fleetTrend },
  { path: '/discovery', answer: discovery },
  { path: '/discovery/workloads', answer: discoveredWorkloads },
  { path: '/discovery/skipped', answer: () => ({ items: [], total: 0 }) satisfies Schemas['SkippedWorkloadList'] },
  { path: '/costs', answer: forAllClusters(costs) },
  { path: '/costs/current', answer: forAllClusters(currentCosts) },
];
