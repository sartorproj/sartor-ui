import { describe, expect, test } from 'bun:test';
import { asRecord, normalizeTailoring, type Tailoring } from '../api';
import { changeHistory } from '../changeHistory';
import { statusChangeLabel } from '../gitops';
import { changeRecord, changesWithBaseline, tailoringOf, withV1Details, workloadRow, workloadSummary } from './adapters';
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
