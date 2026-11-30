import { describe, expect, test } from 'bun:test';
import { normalizeExplanation, type Tailoring } from './api';
import { GIB } from './resourceUnits';
import {
  analysisLine,
  autoscalerChips,
  autoscalerContext,
  autoscalingFitModel,
  basedOn,
  containerResources,
  formatExplanationValue,
  normalizeController,
  recommendationGroups,
  savingEstimate,
  stepViews,
  summaryTiles,
  summaryWarnings,
  verdict,
  windowText,
  workloadTotals,
  type ObservedUsage,
} from './tailoringDetail';

type Status = Tailoring['status'];
type Container = NonNullable<NonNullable<Status['lastAnalysis']>['containers']>[number];

const container = (name: string, overrides: Partial<Container> = {}): Container => ({
  name,
  current: { requests: { cpu: '1', memory: '4Gi' }, limits: { cpu: '2' } },
  recommended: { requests: { cpu: '100m', memory: '2Gi' }, limits: { cpu: '500m' } },
  p95CPU: '80m',
  p99CPU: '120m',
  p95Memory: '1500Mi',
  ...overrides,
});

const resources = (...containers: Container[]) => containerResources({ status: { lastAnalysis: { containers } } as Status });

const HPA = {
  kind: 'HorizontalPodAutoscaler',
  name: 'example-api',
  minReplicas: 20,
  maxReplicas: 40,
  utilizationTargets: [{ resource: 'cpu', averageUtilization: 60 }],
};
const SCALING = { replicas: { min: 20, typical: 20, max: 24 }, alignedResources: ['cpu'], containers: [{ name: 'app', cpu: { sizing: 'HPAUtilization', perPodUsage: '39m' } }] };

const hpaCtx = () => autoscalerContext({ autoscalers: [HPA], scaling: SCALING } as unknown as Status);
const noHpaCtx = () => autoscalerContext({ autoscalers: [], scaling: { replicas: { typical: 3 } } } as unknown as Status);
const oldServerCtx = () => autoscalerContext({} as Status);

describe('autoscalerContext', () => {
  test('reads an HPA with its target and range', () => {
    const ctx = hpaCtx();
    expect(ctx.reported).toBe(true);
    expect(ctx.horizontal).toEqual([{ kind: 'HPA', name: 'example-api', min: 20, max: 40, targets: [{ resource: 'cpu', percent: 60 }], other: [] }]);
    expect(autoscalerChips(ctx)).toEqual([{ kind: 'HPA', text: 'HPA · cpu 60% · 20–40' }]);
  });

  test('a ScaledObject and the HPA it owns are one KEDA scaler on memory', () => {
    const ctx = autoscalerContext({
      autoscalers: [
        { kind: 'ScaledObject', name: 'example-queue' },
        { kind: 'HorizontalPodAutoscaler', name: 'keda-hpa-example-queue', managedBy: 'example-queue', minReplicas: 1, maxReplicas: 10, utilizationTargets: [{ resource: 'memory', averageUtilization: 75 }], otherMetrics: ['prometheus'] },
        { kind: 'VerticalPodAutoscaler', name: 'example-queue', updateMode: 'Auto' },
      ],
    } as unknown as Status);
    expect(ctx.horizontal).toHaveLength(1);
    expect(autoscalerChips(ctx).map((c) => c.text)).toEqual(['KEDA · memory 75%, prometheus · 1–10', 'VPA · Auto']);
  });

  test('an older server reports no autoscalers at all', () => {
    expect(oldServerCtx().reported).toBe(false);
    expect(noHpaCtx().reported).toBe(true);
  });
});

describe('summary tiles', () => {
  test('per-pod requests with workload totals at the typical replicas', () => {
    const [cpu, memory, limit, replicas] = summaryTiles(resources(container('app')), hpaCtx());
    expect(cpu).toMatchObject({ current: '1000m', recommended: '100m', tone: 'good' });
    expect(cpu.detail).toBe('−90% · 20 cores → 2 cores at 20 pods');
    expect(memory).toMatchObject({ current: '4Gi', recommended: '2Gi' });
    expect(limit).toMatchObject({ current: '2000m', recommended: '500m' });
    expect(replicas.label).toBe('Replicas (HPA 20–40)');
    expect(replicas.current).toBe('20');
  });

  test('sums containers per pod and says when only some have a value', () => {
    const [cpu] = summaryTiles(resources(container('app'), container('sidecar', { current: {}, recommended: { requests: { cpu: '20m' } } })), noHpaCtx());
    expect(cpu.current).toBe('1000m');
    expect(cpu.recommended).toBe('120m');
    expect(cpu.detail).toContain('today set on 1 of 2 containers');
  });

  test('never shows an unexplained dash or 0m', () => {
    const tiles = summaryTiles(resources(container('app', { current: {}, recommended: {} })), oldServerCtx());
    for (const t of tiles) {
      expect(t.current).not.toMatch(/^(—|-|0m)$/);
      expect(t.detail.length).toBeGreaterThan(0);
    }
    expect(tiles[3]).toMatchObject({ current: 'not reported', detail: 'replica counts need a newer Sartor server' });
  });

  test('shows the projected replicas for a CPU HPA', () => {
    const replicas = summaryTiles(resources(container('app')), hpaCtx(), { lo: 24, hi: 40 })[3];
    expect(replicas.recommended).toBe('24–40');
  });
});

describe('verdict', () => {
  test('names the biggest gap against what the HPA needs', () => {
    const v = verdict(resources(container('app')), hpaCtx());
    expect(v.badge.label).toBe('Over-provisioned');
    expect(v.headline).toBe('CPU request is 10× higher than the HPA needs');
    expect(v.why).toContain('Each pod uses about 39m of CPU on average.');
    expect(v.why).toContain('well under the 60% target');
  });

  test('under-provisioned and mixed', () => {
    const up = container('app', { recommended: { requests: { cpu: '2', memory: '8Gi' } } });
    expect(verdict(resources(up), noHpaCtx()).badge.label).toBe('Under-provisioned');
    const mixed = container('app', { recommended: { requests: { cpu: '100m', memory: '8Gi' } } });
    expect(verdict(resources(mixed), noHpaCtx()).headline).toBe('CPU request can come down, memory request should go up');
  });

  test('without a recommendation', () => {
    const v = verdict(resources(container('app', { recommended: {} })), noHpaCtx());
    expect(v.badge.label).toBe('No recommendation yet');
  });

  test('scope names one container or counts several', () => {
    expect(verdict(resources(container('app')), noHpaCtx()).scope).toBe('container app');
    expect(verdict(resources(container('a'), container('b')), noHpaCtx()).scope).toBe('2 containers, summed per pod');
  });
});

describe('savingEstimate', () => {
  test('is the request change over the workload, without prices', () => {
    const s = savingEstimate(resources(container('app')), hpaCtx())!;
    expect(s.lines.map((l) => l.text)).toEqual(['−18 cores', '−40 GiB memory']);
    expect(s.basis).toBe('requested, at the typical 20 pods');
    expect(JSON.stringify(s)).not.toMatch(/[$€£]/);
  });

  test('per pod when the replica count is unknown', () => {
    const s = savingEstimate(resources(container('app')), oldServerCtx())!;
    expect(s.lines[0].text).toBe('−900m CPU');
    expect(s.basis).toContain('not reported');
  });

  test('keeps the server text and is undefined when nothing changes', () => {
    const same = container('app', { recommended: { requests: { cpu: '1', memory: '4Gi' } } });
    expect(savingEstimate(resources(same), noHpaCtx())).toBeUndefined();
    expect(savingEstimate(resources(same), noHpaCtx(), '12% of requests')?.serverText).toBe('12% of requests');
  });
});

describe('summaryWarnings', () => {
  const observed = (o: ObservedUsage) => new Map([['app', o]]);

  test('a recommended CPU limit below the observed max', () => {
    const [w] = summaryWarnings(resources(container('app')), observed({ maxCpu: 0.6 }));
    expect(w.title).toBe('CPU limit 500m is below the observed max of 600m');
  });

  test('a busiest pod more than three times the average', () => {
    const [w] = summaryWarnings(resources(container('app')), observed({ busiestMedianCpu: 0.4, averageMedianCpu: 0.1 }));
    expect(w.title).toBe('Busiest pod runs ~4× the average');
    expect(summaryWarnings(resources(container('app')), observed({ busiestMedianCpu: 0.3, averageMedianCpu: 0.1 }))).toEqual([]);
  });

  test('at most two, and none without usage data', () => {
    const many = summaryWarnings(resources(container('app')), observed({ maxCpu: 1, busiestMedianCpu: 0.5, averageMedianCpu: 0.1 }));
    expect(many.map((w) => w.key)).toEqual(['limit', 'busiest']);
    expect(summaryWarnings(resources(container('app')), new Map())).toEqual([]);
    expect(summaryWarnings(resources(container('app')), observed({ busiestMedianCpu: 0.5, averageMedianCpu: 0 }))).toEqual([]);
  });

  test('names the container when there are several', () => {
    const [w] = summaryWarnings(resources(container('app'), container('sidecar')), new Map([['sidecar', { maxCpu: 1 }]]));
    expect(w.title).toContain('(container sidecar)');
  });
});

describe('recommendation table', () => {
  const explanation = normalizeExplanation({
    containers: [
      {
        name: 'app',
        cpu: [
          { key: 'avg', label: 'Average per pod at P95', basis: 'averagePerPod', output: { value: 0.039, unit: 'cores' } },
          { key: 'request', label: 'Request for the HPA target', basis: 'rule', output: { value: 100, unit: 'millicores' } },
          { key: 'limit', label: 'Busiest pod P99', basis: 'busiestPod', field: 'limit', output: { value: 0.5, unit: 'cores' } },
        ],
      },
    ],
  });

  test('rows carry units, change and basis', () => {
    const [group] = recommendationGroups({ containers: resources(container('app')), explanation, ctx: hpaCtx() });
    const cpu = group.rows.find((r) => r.field === 'cpuRequest')!;
    expect(cpu).toMatchObject({ currentText: '1000m', recommendedText: '100m', changeText: '−900m (−90%)', changeTone: 'good' });
    expect(cpu.basedOn).toEqual({ basis: 'averagePerPod', text: 'average per pod at P95, then a Sartor rule' });
    const limit = group.rows.find((r) => r.field === 'cpuLimit')!;
    expect(limit.basedOn.basis).toBe('busiestPod');
  });

  test('without an HPA the average-per-pod tag is dropped', () => {
    const [group] = recommendationGroups({ containers: resources(container('app')), explanation, ctx: noHpaCtx() });
    expect(group.rows[0].basedOn.basis).toBeUndefined();
  });

  test('missing values read as words', () => {
    const [group] = recommendationGroups({ containers: resources(container('app', { current: { requests: { cpu: '1' } }, recommended: {} })), ctx: noHpaCtx() });
    const cpu = group.rows.find((r) => r.field === 'cpuRequest')!;
    expect(cpu).toMatchObject({ recommendedText: 'not recommended', changeText: 'n/a' });
    const limit = group.rows.find((r) => r.field === 'cpuLimit')!;
    expect(limit).toMatchObject({ currentText: 'none set', recommendedText: 'none set', changeText: 'no limit either way' });
  });

  test('falls back to the sizing mode, then the fit profile', () => {
    expect(basedOn({ container: 'app', field: 'cpuRequest', sizing: { sizing: 'PerPod', spiky: false }, hideAveragePerPod: true })).toEqual({ basis: 'busiestPod', text: 'busiest pod usage' });
    expect(basedOn({ container: 'app', field: 'memoryRequest', fitProfileName: 'balanced', hideAveragePerPod: true })).toEqual({ text: 'fit profile balanced' });
  });

  test('workload totals need a replica count', () => {
    expect(workloadTotals(resources(container('app')), 20)).toBe('CPU 20 cores → 2 cores · Memory 80 GiB → 40 GiB');
    expect(workloadTotals(resources(container('app')), 0)).toBeUndefined();
    expect(workloadTotals(resources(container('app')), undefined)).toBeUndefined();
  });
});

describe('calculation steps', () => {
  test('formats values in the page units', () => {
    expect(formatExplanationValue({ value: 0.0386, unit: 'cores' }, 'cpu')).toBe('39m');
    expect(formatExplanationValue({ value: 0.0045, unit: 'cores' }, 'cpu')).toBe('4.5m');
    expect(formatExplanationValue({ value: 250, unit: 'millicores' }, 'cpu')).toBe('250m');
    expect(formatExplanationValue({ value: 2 * GIB, unit: 'bytes' }, 'memory')).toBe('2Gi');
    expect(formatExplanationValue({ value: 1536, unit: 'MiB' }, 'memory')).toBe('1.5Gi');
    expect(formatExplanationValue({ value: 0.6, unit: 'fraction' }, 'cpu')).toBe('60%');
    expect(formatExplanationValue({ value: 1, unit: 'pods' }, 'cpu')).toBe('1 pod');
    expect(formatExplanationValue({ value: '250m' }, 'cpu')).toBe('250m');
    expect(formatExplanationValue({ value: '512Mi' }, 'memory')).toBe('512Mi');
    expect(formatExplanationValue(undefined, 'cpu')).toBe('');
  });

  test('numbers the steps and builds a formula from the inputs', () => {
    const steps = normalizeExplanation({
      containers: [
        {
          name: 'app',
          cpu: [
            { key: 'total', label: 'Total P95', basis: 'total', inputs: [{ name: 'sum', value: 0.78, unit: 'cores' }], output: { value: 0.78, unit: 'cores' } },
            { key: 'avg', label: 'Average per pod', basis: 'averagePerPod', inputs: { total: { value: 0.78, unit: 'cores' }, pods: { value: 20, unit: 'pods' } }, output: { value: 0.039, unit: 'cores' } },
          ],
        },
      ],
    })!.containers[0].cpu;
    const views = stepViews(steps, 'cpu');
    expect(views.map((v) => [v.n, v.basis, v.formula, v.result])).toEqual([
      [1, 'total', 'sum 780m', '780m'],
      [2, 'averagePerPod', 'total 780m · pods 20 pods', '39m'],
    ]);
    expect(stepViews(steps, 'cpu', { hideAveragePerPod: true })[1].basis).toBeUndefined();
  });
});

describe('autoscaling fit (form B)', () => {
  const fit = normalizeExplanation({
    containers: [],
    autoscalingFit: {
      cpu: { currentController: 'HPA', suggestedController: 'HPA', reason: 'CPU follows traffic.', evidence: ['CPU tracks request rate'] },
      memory: { currentController: 'none', suggestedController: 'VPA', reason: 'Memory is flat per pod.', evidence: [{ text: 'memory flat per pod' }] },
    },
  })!.autoscalingFit;

  test('today and suggested per resource, with evidence and why', () => {
    const model = autoscalingFitModel(hpaCtx(), resources(container('app')), fit);
    expect(model.available).toBe(true);
    expect(model.headline).toBe('Add a VPA for memory only, so the HPA keeps CPU');
    const [cpu, memory] = model.rows;
    expect(cpu.today.controller).toBe('HPA');
    expect(cpu.suggested).toMatchObject({ controller: 'HPA', unchanged: true });
    expect(memory.today).toMatchObject({ controller: 'Nobody', detail: 'fixed 4Gi request, set by hand' });
    expect(memory.suggested).toMatchObject({ controller: 'VPA', extra: 'controlledResources: [memory]' });
    expect(model.evidence.map((e) => e.text)).toEqual(['CPU tracks request rate', 'memory flat per pod']);
    expect(model.why).toBe('CPU follows traffic. Memory is flat per pod.');
    expect(model.replicas).toBe('Replicas: HPA 20–40, scaling on cpu 60%');
  });

  test('without a suggestion it still shows who controls what today', () => {
    const model = autoscalingFitModel(hpaCtx(), resources(container('app')), undefined);
    expect(model.available).toBe(false);
    expect(model.rows.map((r) => r.today.controller)).toEqual(['HPA', 'Nobody']);
    expect(model.rows.every((r) => r.suggested === undefined)).toBe(true);
  });

  test('an older server does not claim nobody controls the workload', () => {
    const model = autoscalingFitModel(oldServerCtx(), resources(container('app')), undefined);
    expect(model.reported).toBe(false);
    expect(model.rows.map((r) => [r.today.controller, r.today.tone])).toEqual([
      ['Not reported', 'unknown'],
      ['Not reported', 'unknown'],
    ]);
    expect(model.replicas).toBe('Replicas: not reported by this server');
  });

  test('HPA and VPA on the same resource is flagged', () => {
    const ctx = autoscalerContext({ autoscalers: [HPA, { kind: 'VerticalPodAutoscaler', updateMode: 'Auto' }] } as unknown as Status);
    const cpu = autoscalingFitModel(ctx, resources(container('app')), undefined).rows[0].today;
    expect(cpu).toMatchObject({ controller: 'HPA + VPA', tone: 'warn' });
  });

  test.each([
    ['HorizontalPodAutoscaler', 'HPA'],
    ['keda', 'KEDA'],
    ['hpa+vpa', 'HPA + VPA'],
    ['nobody', 'None'],
    ['', 'None'],
    [undefined, 'None'],
  ])('normalizeController(%p) is %p', (raw, controller) => {
    expect(normalizeController(raw)).toBe(controller);
  });
});

describe('analysis line', () => {
  const now = Date.parse('2026-01-01T12:00:00Z');

  test('age and window', () => {
    expect(analysisLine('2026-01-01T11:56:00Z', '168h', now)).toBe('analysed 4 min ago · last 7 days');
    expect(analysisLine(undefined, undefined, now)).toBeUndefined();
    expect(analysisLine('not a date', '24h', now)).toBe('last 24 hours');
  });

  test('window text', () => {
    expect(windowText('1h')).toBe('last 1 hour');
    expect(windowText('7d')).toBe('last 7 days');
    expect(windowText('P7D')).toBe('window P7D');
  });
});
