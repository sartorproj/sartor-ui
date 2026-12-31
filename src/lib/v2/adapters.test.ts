import { describe, expect, test } from 'bun:test';
import { asRecord, normalizeTailoring, type Tailoring } from '../api';
import { changeHistory } from '../changeHistory';
import { statusChangeLabel } from '../gitops';
import { atelierSummary, changeRecord, changesWithBaseline, discoveryReport, fitProfile, strategy, tailoringOf, withV1Details, workloadRow, workloadSummary } from './adapters';
import type { Schemas } from './client';
import { workload } from './testFixtures';

const AT = '2026-01-05T10:00:00Z';
const detail = (over: Partial<Schemas['WorkloadDetail']> = {}): Schemas['WorkloadDetail'] => ({ ...workload(), conditions: [], ...over });
const recommendation = (over: Partial<Schemas['Recommendation']> = {}): Schemas['Recommendation'] => ({
  workload: workload(),
  tailoring: { namespace: 'apps', name: 'example-api' },
  analyzedAt: AT,
  containers: [{ name: 'app', current: { requests: { cpu: '1' } }, recommended: { requests: { cpu: '500m' } } }],
  estimatedSaving: {},
  reason: '',
  applicable: true,
  ...over,
});
const v1 = (over: Partial<Tailoring['spec']> = {}, analysis: object = {}) =>
  normalizeTailoring({
    metadata: { namespace: 'apps', name: 'example-api' },
    spec: { target: { kind: 'Deployment', name: 'example-api' }, fitProfileRef: { name: 'balanced', namespace: 'sartor' }, writeBack: { repository: 'example/apps' }, paused: true, ...over },
    status: { lastAnalysis: { timestamp: AT, containers: [{ name: 'app', p95CPU: '80m', p99CPU: '120m' }], confidence: { windows: 3 }, ...analysis } },
  });

test('a workload in the list', () => {
  const w = workload({ ready: { status: 'False', reason: 'TargetNotFound', message: 'gone' }, pullRequest: { provider: 'gitlab', number: 7, state: 'open' }, component: 'hot' });
  expect(workloadSummary(w)).toMatchObject({
    name: 'example-api',
    cluster: 'example-east',
    path: '/clusters/example-east/namespaces/apps/workloads/Deployment/example-api?component=hot',
    notReadyReason: 'TargetNotFound',
    gitProvider: 'gitlab',
    prNumber: 7,
  });
  expect(workloadSummary(workload()).notReadyReason).toBeUndefined();
  expect(workloadRow(w)).toMatchObject({ workloadName: 'example-api/hot', replicas: 2, ref: { component: 'hot', group: 'apps' } });
});

describe('the detail page', () => {
  test('names the cluster of the target only when it is another one', () => {
    expect(tailoringOf(detail(), recommendation(), 'example-east').spec.target.cluster).toBeUndefined();
    expect(tailoringOf(detail(), recommendation(), 'example-west').spec.target.cluster).toBe('example-east');
  });

  test('a workload that was never analyzed has no analysis', () => {
    expect(tailoringOf(detail(), recommendation({ analyzedAt: undefined, containers: [] })).status.lastAnalysis).toBeUndefined();
  });

  test('the provider of the last change is known without its record', () => {
    const t = tailoringOf(detail({ pullRequest: { provider: 'gitlab', number: 7, url: 'https://git.example.com/a/7', state: 'open' } }), recommendation());
    expect(statusChangeLabel(t.status)).toBe('MR !7');
  });
});

describe('withV1Details', () => {
  const t = tailoringOf(detail(), recommendation({ confidence: { score: 90, level: 'high' } as Schemas['Confidence'] }), 'example-east');

  test('adds what the API v2 leaves out and keeps its values', () => {
    const merged = withV1Details(t, v1(), 'example-east');
    expect(merged.status.lastAnalysis?.containers?.[0]).toMatchObject({ p95CPU: '80m', p99CPU: '120m', recommended: { requests: { cpu: '500m' } } });
    expect(merged.spec).toMatchObject({ writeBack: { repository: 'example/apps' }, fitProfileRef: { namespace: 'sartor' }, paused: false });
    expect(asRecord(asRecord(merged.status.lastAnalysis).confidence)).toMatchObject({ score: 90, windows: 3 });
  });

  test('takes nothing from another workload, cluster or analysis', () => {
    expect(withV1Details(t, undefined, 'example-east')).toBe(t);
    expect(withV1Details(t, v1({ target: { kind: 'StatefulSet', name: 'example-api' } as Tailoring['spec']['target'] }), 'example-east')).toBe(t);
    expect(withV1Details(t, v1({ target: { kind: 'Deployment', name: 'example-api', cluster: 'example-west' } as Tailoring['spec']['target'] }), 'example-east')).toBe(t);
    expect(withV1Details(t, v1({}, { timestamp: '2026-01-05T11:00:00Z' }), 'example-east')).toBe(t);
  });
});

test('changes read as those of a Tailoring, with the signals before the merge when they are known', () => {
  const change: Schemas['Change'] = {
    id: '1',
    workload: workload(),
    tailoring: { namespace: 'apps', name: 'example-api' },
    phase: 'merged',
    provider: 'gitlab',
    number: 7,
    url: 'https://git.example.com/a/7',
    state: 'merged',
    createdAt: AT,
    mergeCommit: '6f1c2d9aaaaaaaa',
    before: [{ name: 'app', requests: { cpu: '1' } }],
    written: [{ name: 'app', requests: { cpu: '500m' } }],
  };
  const recorded = { status: { changes: [{ prNumber: 7, prUrl: change.url, baseline: [{ name: 'app' }], baselineWindow: '7d' }] } } as unknown as Tailoring;
  const [withSignals] = changesWithBaseline([changeRecord(change)], recorded);
  expect(withSignals).toMatchObject({ baselineWindow: '7d' });
  expect(changesWithBaseline([changeRecord(change)], undefined)[0].baseline).toBeUndefined();
  const [view] = changeHistory({ status: { changes: [withSignals] } } as unknown as Tailoring);
  expect(view).toMatchObject({ title: 'MR !7', state: 'merged', commit: '6f1c2d9' });
});

describe('discoveryReport', () => {
  test('names the cluster, tailoring and failure of each workload and skipped one', () => {
    const report = discoveryReport(
      { cluster: 'example-east', state: 'ready', generatedAt: AT, failedAt: '2026-01-06T10:00:00Z' } as unknown as Schemas['ClusterDiscovery'],
      [
        { cluster: 'example-east', namespace: 'apps', kind: 'Deployment', name: 'example-api', replicas: 2, tailoring: { namespace: 'apps', name: 'example-api' }, savings: {} },
        { cluster: 'example-east', namespace: 'apps', kind: 'Deployment', name: 'example-plain', replicas: 1, savings: {} },
      ] as unknown as Schemas['DiscoveredWorkload'][],
      [{ workload: { cluster: 'example-east', namespace: 'apps', kind: 'Deployment', name: 'example-old' }, reason: 'scaledToZero' }] as unknown as Schemas['SkippedWorkload'][],
    );
    expect(report.cluster).toBe('example-east');
    expect(report.failedAt).toBe('2026-01-06T10:00:00Z');
    expect(report.workloads.map((w) => w.name)).toEqual(['example-api', 'example-plain']);
    expect(report.workloads[0]).toMatchObject({ cluster: 'example-east', tailoringRef: { namespace: 'apps', name: 'example-api' } });
    expect(report.workloads[1].tailoringRef).toBeUndefined();
    expect(report.skipped[0]).toMatchObject({ name: 'example-old', cluster: 'example-east', reason: 'scaledToZero' });
  });
});

describe('fitProfile, strategy and atelierSummary', () => {
  test('a fit profile in the form the detail page reads', () => {
    const f = fitProfile({
      cluster: 'example-east', namespace: 'sartor', name: 'balanced', strategy: 'percentile', displayName: 'Balanced',
      priority: 10, workloads: 3, createdAt: AT, parameters: { p95: 95 }, safetyRails: { maxDecreasePercent: 50 },
      validation: { strategyValid: true, parametersValid: false, message: 'bad', checkedAt: AT },
    } as unknown as Schemas['FitProfile']);
    expect(f).toMatchObject({
      metadata: { name: 'balanced', namespace: 'sartor', creationTimestamp: AT },
      spec: { strategy: 'percentile', displayName: 'Balanced', priority: 10 },
      status: { strategyValid: true, parametersValid: false, validationMessage: 'bad', usageCount: 3, lastValidated: AT },
    });
    expect(f.spec.safetyRailsOverride).toEqual({ maxDecreasePercent: 50 });
  });

  test('a strategy as the YAML generator reads it', () => {
    expect(strategy({ name: 'percentile', displayName: 'Percentile', description: 'd', parametersSchema: { type: 'object' }, exampleParameters: { p95: 95 } } as Schemas['Strategy'])).toMatchObject({
      name: 'percentile',
      exampleParameters: { p95: 95 },
    });
  });

  test('the settings, with the managed count from the workloads', () => {
    const settings = {
      name: 'default',
      metricsSource: { type: 'clickhouse', url: 'https://ch.example.com', connected: true },
      gitProvider: { type: 'gitlab', connected: true, reason: 'TokenExpiresSoon', message: 'expires' },
      argoCD: { enabled: true, connected: true },
      flux: { enabled: false },
      openCost: { enabled: true, connected: false, url: 'https://opencost.example.com' },
    } as unknown as Schemas['Settings'];
    expect(atelierSummary(settings, 7)).toMatchObject({
      name: 'default',
      gitProviderType: 'gitlab',
      gitProviderConnected: true,
      gitProviderReason: 'TokenExpiresSoon',
      prometheusConnected: false,
      prometheusUrl: '',
      argoCDEnabled: true,
      argoCDConnected: true,
      fluxEnabled: false,
      openCostEnabled: true,
      openCostConnected: false,
      openCostUrl: 'https://opencost.example.com',
      managedTailorings: 7,
    });
    expect(atelierSummary(settings).managedTailorings).toBe(0);
  });
});
