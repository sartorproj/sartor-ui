import { expect, test } from 'bun:test';
import { alertSpan, changedBefore, evidenceRows, usageLines } from './evidence';
import type { Schemas } from './v2/client';

type Evidence = Schemas['AlertEvidence'];

const OPENED = '2026-12-30T12:00:00Z';
const START = Date.parse(OPENED);
const HOUR = 3_600_000;
const time = (minutes: number) => new Date(START + minutes * 60_000).toISOString();
const alert = { id: 'a', receiver: 'grafana', state: 'firing', severity: 'critical', title: 'Slow', generation: 1, openedAt: OPENED, lastSeenAt: OPENED, signalCount: 1 } as Schemas['Alert'];
const change = (id: string, minutes: number, type: Schemas['ClusterChangeType'] = 'rollout'): Schemas['ClusterChange'] => ({ id, cluster: 'east', at: time(minutes), count: 1, type, object: { kind: 'Deployment', name: 'cart' } });
const evidence = (more: Partial<Evidence> = {}): Evidence => ({
  generation: 1,
  complete: true,
  changes: { status: 'ready', items: [] },
  usage: { status: 'ready', containers: [] },
  sizing: { status: 'ready', containers: [] },
  sartorChanges: { status: 'ready', items: [] },
  promotions: { status: 'ready', items: [] },
  logs: { status: 'ready' },
  ...more,
});
const span = alertSpan(OPENED, START + 5 * HOUR);
const row = (id: string, e?: Evidence) => evidenceRows(alert, e, span).find((r) => r.id === id);

test('the time goes from two hours before to one hour after, or to now', () => {
  expect(span).toEqual({ from: START - 2 * HOUR, to: START + HOUR });
  expect(alertSpan(OPENED, START + 600_000).to).toBe(START + 600_000);
  expect(alertSpan(OPENED, START - 1).to).toBeGreaterThan(START);
});

test('a row without events says why, unless everything was read', () => {
  expect(row('changes', evidence())?.state).toBeUndefined();
  expect(row('changes', evidence({ changes: { status: 'agentTooOld', items: [] } }))?.state).toBe('Needs a newer agent');
  expect(row('changes', evidence({ changes: { status: 'partial', items: [] } }))?.state).toBe('Some of it is missing');
  expect(row('changes')).toBeUndefined();
});

test('a gap is in the row that it is about, also without any event', () => {
  const e = evidence({ changes: { status: 'notRecorded', items: [], gaps: [{ cluster: 'east', reason: 'forbidden', types: ['node'] }] } });
  expect(row('kubernetes', e)?.gaps).toMatchObject([{ from: span.from, to: span.to }]);
  expect(row('changes', e)?.state).toBe('Not recorded');
});

test('types of a newer server are among the changes', () => {
  expect(row('changes', evidence({ changes: { status: 'ready', items: [change('new', -5, 'scaled' as 'spec'), change('node', -6, 'node')] } }))?.events.map((e) => e.id)).toEqual(['new']);
});

test('there is no row for promotions without Kargo, but one when it does not answer', () => {
  expect(row('promotions', evidence({ promotions: { status: 'off', items: [] } }))).toBeUndefined();
  expect(row('promotions', evidence({ promotions: { status: 'unavailable', items: [] } }))?.state).toBe("The source didn't answer");
});

test('what changed before is nearest first, with gaps and without warnings', () => {
  const e = evidence({
    changes: {
      status: 'partial',
      items: [change('far', -90), change('near', -5), change('after', 5), change('warning', -1, 'kubernetesEvent')],
      gaps: [
        { cluster: 'east', reason: 'agentAway', from: time(-60), to: time(-30) },
        { cluster: 'east', reason: 'off', from: time(10) },
      ],
    },
  });
  expect(changedBefore(e, START).map((i) => (i.kind === 'change' ? i.change.id : i.kind === 'gap' ? i.gap.reason : i.kind))).toEqual(['near', 'agentAway', 'far']);
});

test('usage has gaps and limits, and starts with what the fix is about', () => {
  const points = [{ at: time(-1), value: 1.5 }, { at: time(0) }];
  const e = evidence({
    usage: { status: 'ready', containers: [{ container: 'app', memory: points, cpu: points }, { container: 'silent', memory: [{ at: time(0) }] }] },
    sizing: { status: 'ready', containers: [{ container: 'app', current: { limits: { memory: '2Gi', cpu: '500m' } } }] },
  });
  expect(usageLines(e).map((l) => [l.container, l.resource, l.limit])).toEqual([['app', 'memory', 2], ['app', 'cpu', 0.5]]);
  expect(usageLines(e, { container: 'app', resource: 'cpu' })[0].resource).toBe('cpu');
  expect(usageLines(e)[0].points[1].value).toBeNull();
});
