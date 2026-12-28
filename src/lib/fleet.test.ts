import { describe, expect, test } from 'bun:test';
import { normalizeFleet, normalizeWorkloadRow } from './api';
import {
  fleetChange,
  fleetChartSummary,
  fleetErrorTitle,
  fleetFilterOptions,
  fleetNotes,
  fleetProgress,
  fleetRefetchInterval,
  fleetUnit,
  formatFleetAmount,
  fullScale,
  keepLoadedSteps,
  parseFleetView,
  requestedScale,
  serializeFleetView,
  topMovers,
} from './fleet';
import { exampleRow, excludedRow, increaseRow } from './testFixtures';

const HOUR = 3600;
const T0 = 1798416000;
const steps = (n: number) => Array.from({ length: n }, (_, i) => T0 + i * HOUR);
const fill = <T,>(n: number, value: T) => Array.from({ length: n }, () => value);

const fleet = (over: Record<string, unknown> = {}) =>
  normalizeFleet({
    scope: 'managed',
    workloads: 3,
    step: '1h',
    supported: true,
    partial: false,
    timestamps: steps(4),
    cpu: { requested: [400, 400, 200, 200], limits: [600, 600, 300, 300], usage: [80, 90, 85, 80] },
    memory: { requested: [2048, 2048, 1024, 1024], limits: fill(4, 4096), usage: fill(4, 512) },
    ...over,
  });

describe('view state', () => {
  test('reads the URL and drops what the server would reject', () => {
    expect(parseFleetView(new URLSearchParams('window=720h&scope=all&cluster=a,b&cluster=a&namespace=apps&namespace=Not_A_Name'))).toEqual({
      window: '720h',
      scope: 'all',
      clusters: ['a', 'b'],
      namespaces: ['apps'],
    });
    expect(parseFleetView(new URLSearchParams('window=24h&scope=mine'))).toEqual({ window: '168h', scope: undefined, clusters: [], namespaces: [] });
  });

  test('the default view has an empty query, others survive a round trip', () => {
    expect(serializeFleetView(parseFleetView(new URLSearchParams())).toString()).toBe('');
    const view = parseFleetView(new URLSearchParams('window=336h&scope=managed&cluster=example-east&namespace=apps'));
    expect(parseFleetView(serializeFleetView(view))).toEqual(view);
  });
});

describe('partial reports', () => {
  const cpu = { requested: [null, null, 200, 200], limits: [null, null, 300, 300], usage: [null, null, 85, 80] };
  const partial = fleet({ partial: true, cpu, memory: undefined });

  test('are repeated right away, then slower, and complete ones rarely', () => {
    expect(fleetRefetchInterval(partial, 1)).toBe(1000);
    expect(fleetRefetchInterval(partial, 100)).toBe(30_000);
    expect(fleetRefetchInterval(fleet(), 1)).toBe(300_000);
    expect(fleetRefetchInterval(undefined, 0)).toBe(300_000);
  });

  test('report what is still missing', () => {
    expect(fleetProgress(partial)).toEqual({ days: 0, loadedDays: 0, missing: [[T0, T0 + HOUR]] });
    const days = fleet({ partial: true, timestamps: steps(72), cpu: { requested: [...fill(24, null), ...fill(48, 5)] }, memory: undefined });
    expect(fleetProgress(days)).toEqual({ days: 3, loadedDays: 2, missing: [[T0, T0 + 23 * HOUR]] });
    expect(fleetProgress(fleet())).toBeUndefined();
  });

  test('keep the values an earlier answer already had', () => {
    const merged = keepLoadedSteps(fleet(), fleet({ partial: true, cpu }));
    expect(merged.cpu?.requested).toEqual([400, 400, 200, 200]);
    expect(merged.partial).toBe(true);
    const complete = fleet({ cpu });
    expect(keepLoadedSteps(fleet(), complete)).toBe(complete);
  });
});

describe('amounts', () => {
  test('the change goes from the first to the last value', () => {
    expect(fleetChange(steps(4), [null, 400, 200, null])).toEqual({ first: 400, firstAt: T0 + HOUR, last: 200, change: -200, percent: -50 });
    expect(fleetChange(steps(1), [0])?.percent).toBeUndefined();
    expect(fleetChange(steps(2), [null, null])).toBeUndefined();
  });

  test('memory switches to TiB from 1024 GiB', () => {
    expect(formatFleetAmount('memory', 1536)).toBe('1.5 TiB');
    expect(formatFleetAmount('memory', 512)).toBe('512 GiB');
    expect(formatFleetAmount('cpu', 208.4)).toBe('208 cores');
    expect(formatFleetAmount('cpu', null)).toBe('—');
  });

  test('the full axis starts at zero and follows the visible series', () => {
    const { cpu } = fleet();
    expect(fullScale(cpu!, ['requested', 'limits', 'usage'], fleetUnit('cpu', 600)).domain).toEqual([0, 600]);
    expect(fullScale(cpu!, ['usage'], fleetUnit('cpu', 90)).domain).toEqual([0, 100]);
  });

  test('the fitted axis makes a 1% drop easy to see', () => {
    const { cpu } = fleet({ cpu: { requested: [20000, 20000, 19800, 19800], limits: fill(4, 60000), usage: fill(4, 4000) } });
    const { domain, ticks } = requestedScale(cpu!, fleetUnit('cpu', 60000))!;
    expect(domain[0]).toBeGreaterThan(19000);
    expect(domain[0]).toBeLessThanOrEqual(19800);
    expect(domain[1]).toBeGreaterThanOrEqual(20000);
    expect(200 / (domain[1] - domain[0])).toBeGreaterThanOrEqual(0.4);
    expect(ticks.length).toBeLessThanOrEqual(7);
  });

  test('the fitted axis copes with a flat, a zero and a missing line', () => {
    const cpu = (requested: Array<number | null>) => fleet({ cpu: { requested } }).cpu!;
    const unit = fleetUnit('cpu', 1);
    for (const scale of [requestedScale(cpu(fill(4, 100)), unit)!, requestedScale(cpu(fill(4, 0)), unit)!]) {
      expect(scale.domain[1]).toBeGreaterThan(scale.domain[0]);
      expect(scale.domain[0]).toBeGreaterThanOrEqual(0);
    }
    expect(requestedScale(cpu(fill(4, null)), unit)).toBeUndefined();
  });

  test('describes the chart in words', () => {
    const report = fleet();
    expect(fleetChartSummary('cpu', report.timestamps, report.cpu!)).toMatch(/^CPU requested went from 400 cores on .+ to 200 cores now\. Average usage is now 80\.0 cores\.$/);
  });
});

describe('notes', () => {
  test('explain a late start, containers without a limit and Tailorings left out', () => {
    const notes = fleetNotes(
      fleet({
        dataFrom: new Date((T0 + 2 * HOUR) * 1000).toISOString(),
        excluded: { notAnalyzed: 1, invalidTarget: 2 },
        cpu: { requested: fill(4, 1), containersWithoutLimit: 1 },
      }),
    );
    expect(notes).toHaveLength(4);
    expect(notes[0]).toStartWith('Data starts ');
    expect(notes[1]).toBe('1 running container has no CPU limit and is left out of Limits, which can be below Requested.');
    expect(notes[2]).toBe('1 Tailoring not included: no analysis yet.');
    expect(notes[3]).toStartWith('2 Tailorings not included');
  });

  test('are empty when the window is complete', () => {
    expect(fleetNotes(fleet({ dataFrom: new Date(T0 * 1000).toISOString() }))).toEqual([]);
  });

  test('name the series that failed', () => {
    expect(fleetErrorTitle([{ resource: 'cpu', series: 'limits', message: '' }, { resource: 'memory', series: 'usage', message: '' }])).toBe('CPU limits, Memory average usage');
    expect(fleetErrorTitle([{ resource: 'disk', series: 'other', message: '' }])).toBe('disk other');
  });
});

describe('workload rows', () => {
  const rows = [exampleRow(), increaseRow('example-db', 0.5, 1), excludedRow()].map(normalizeWorkloadRow);
  const all = { clusters: [], namespaces: [] };

  test('top movers rank by size of the change in either direction and skip excluded rows', () => {
    const movers = topMovers(rows, all, 'cpu');
    expect(movers.length).toBe(2);
    expect(Math.abs(movers[0].change)).toBeGreaterThanOrEqual(Math.abs(movers[1].change));
    expect(movers.some((m) => m.change > 0)).toBe(true);
    expect(topMovers(rows, all, 'cpu', 1)).toHaveLength(1);
    expect(topMovers(rows, { clusters: ['elsewhere'], namespaces: [] }, 'cpu')).toEqual([]);
  });

  test('filter options keep a selected value that no Tailoring has', () => {
    const options = fleetFilterOptions(rows, { clusters: [], namespaces: ['gone'] });
    expect(options.namespaces).toContain('gone');
    expect(options.namespaces).toContain(rows[0].workloadNamespace);
    expect(options.clusters).not.toContain('');
  });
});
