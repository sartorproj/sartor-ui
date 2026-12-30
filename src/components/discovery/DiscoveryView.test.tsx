import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { normalizeDiscoveryReport } from '@/lib/api';
import { containerSizes, discoveryRows, filterRows, reportWarnings } from '@/lib/discovery';
import { RUNNING_TIME_NOTE } from '@/lib/runningTime';
import { DISCOVERY_REPORT_RESPONSE } from '@/lib/serverContract.fixtures';
import type { Schemas } from '@/lib/v2/client';
import { DiscoveryView } from './DiscoveryView';

const { data } = DISCOVERY_REPORT_RESPONSE;
const [API, REPORTS, LEGACY, WORKER] = data.workloads;
const report = (changes: object = {}) => normalizeDiscoveryReport({ ...data, ...changes });
const TAILORINGS = [{ name: 'api', namespace: 'apps', targetKind: 'Deployment', targetName: 'example-api' }] as never;

const CLUSTER = 'example-east';
type V1Workload = (typeof data.workloads)[number] & { podSecondsPerDay?: number; reason?: string };

const toV2 = (w: V1Workload, over: Partial<Schemas['DiscoveredWorkload']> = {}): Schemas['DiscoveredWorkload'] => ({
  cluster: CLUSTER,
  group: 'apps',
  namespace: w.namespace,
  kind: w.kind,
  name: w.name,
  replicas: w.replicas,
  podSecondsPerDay: w.podSecondsPerDay,
  containers: w.containers,
  provisioning: w.provisioning,
  reason: w.reason,
  message: w.message,
  protected: w.protected,
  signals: w.signals,
  confidence: w.confidence,
  notes: w.notes,
  tailoring: w.name === 'example-api' ? { namespace: 'apps', name: 'api' } : undefined,
  savings: { cpuCores: w.cpuCores, memoryGiB: w.memoryGiB, requestedCpuCores: w.requestedCpuCores, requestedMemoryGiB: w.requestedMemoryGiB, cost: w.cost },
  ...over,
});

const scan = (over: Partial<Schemas['ClusterDiscovery']> = {}): Schemas['ClusterDiscovery'] => ({
  cluster: CLUSTER,
  state: 'ready',
  generatedAt: data.generatedAt,
  window: data.window,
  comparisonWindow: data.comparisonWindow,
  partial: false,
  metricsSource: data.metricsSource,
  totals: data.totals,
  pricing: data.pricing,
  warnings: [],
  ...over,
});

const skippedV2: Schemas['SkippedWorkload'][] = data.skipped.map((s) => ({
  workload: { cluster: CLUSTER, group: 'apps', namespace: s.namespace, kind: s.kind, name: s.name },
  reason: s.reason,
  message: (s as { message?: string }).message,
}));

const readyProps = (over: Partial<Parameters<typeof DiscoveryView>[0]> = {}): Parameters<typeof DiscoveryView>[0] => ({
  scans: [scan()],
  workloads: data.workloads.map((w) => toV2(w)),
  skipped: skippedV2,
  ...over,
});

const html = (props: Parameters<typeof DiscoveryView>[0]) =>
  renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <DiscoveryView now={new Date('2026-12-29T02:08:14Z')} {...props} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
const plain = (markup: string) => markup.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const text = (props: Partial<Parameters<typeof DiscoveryView>[0]>) => plain(html({ scans: [], workloads: [], skipped: [], ...props }));
const rowText = (name: string, props: Parameters<typeof DiscoveryView>[0] = readyProps()) =>
  plain(
    html(props)
      .split('<tr')
      .find((tr) => tr.includes(`>${name}<`))
      ?.split('</tr>')[0] ?? '',
  );

describe('without a scan', () => {
  test('explains how to turn discovery on', () => {
    const t = text({ scans: [{ cluster: CLUSTER, state: 'off' }] });
    expect(t).toContain('Discovery is off');
    expect(t).toContain('--auto-discover ');
    expect(t).toContain('--auto-discover-cluster');
    expect(t).toContain('prometheus.clusterLabel');
    expect(t).toContain('metricsSource.clickhouse.clusterAttribute');
  });

  test('shows why the server has no discovery', () => {
    const t = text({ scans: [{ cluster: CLUSTER, state: 'off' }], missing: 'started without --auto-discover' });
    expect(t).toContain('Discovery is off');
    expect(t).toContain('started without --auto-discover');
  });

  test('a running first scan is not an error, a failed one is', () => {
    const pending = text({ scans: [{ cluster: CLUSTER, state: 'pending' }] });
    expect(pending).toContain('The first scan is running');
    const failed = text({ scans: [{ cluster: CLUSTER, state: 'failed', message: 'the scan failed: connection refused' }] });
    expect(failed).toContain('the scan failed: connection refused');
    expect(failed).toContain('There is no report yet');
    expect(failed).not.toContain('is running');
  });
});

describe('the report', () => {
  test('shows net savings, prices and what the usage was compared with', () => {
    const t = rowText('example-api') && plain(html(readyProps()));
    expect(t).toContain('Scanned about 2 hours ago');
    expect(t).toMatch(/Net savings \$49 \/ month/);
    expect(t).toContain('AWS on-demand list prices for eu-west-1');
    expect(t).toContain('Usage of the last 7 days from Atelier default, compared with the last 30 days.');
    expect(t).toContain('the bill only drops when the freed capacity is removed');
  });

  test('keeps low confidence apart from the net savings', () => {
    expect(plain(html(readyProps()))).toMatch(/Low confidence \$15 \/ month 1 workload, not counted/);
    expect(rowText('example-reports')).toMatch(/Low 34 not counted/);
    const cell = html(readyProps())
      .split('<tr')
      .find((tr) => tr.includes('>example-reports<'))!;
    expect(cell).not.toContain('text-good">$15');
    expect(rowText('example-api')).not.toContain('not counted');
  });

  test('says so when no workload could be compared with a longer window', () => {
    expect(text(readyProps({ scans: [scan({ comparisonWindow: undefined })] }))).toContain('No workload could be compared with a longer window');
    expect(text(readyProps())).not.toContain('No workload could be compared');
  });

  test('without prices it shows CPU and memory only', () => {
    const strip = (o: object) => ({ ...o, cost: undefined });
    const t = text(
      readyProps({
        scans: [scan({ pricing: undefined, totals: { ...strip(data.totals), lowConfidence: strip(data.totals.lowConfidence) } as Schemas['ClusterDiscovery']['totals'] })],
        workloads: data.workloads.map((w) => toV2(w, { savings: { cpuCores: w.cpuCores, memoryGiB: w.memoryGiB, requestedCpuCores: w.requestedCpuCores, requestedMemoryGiB: w.requestedMemoryGiB } })),
      }),
    );
    expect(t).toContain('There are no prices');
    expect(t).toMatch(/Low confidence 0\.40 cores · 1\.0 GiB/);
    expect(t).not.toContain('Net savings');
    expect(t).not.toContain('$');
  });

  test('shows the note of the prices', () => {
    expect(text(readyProps({ scans: [scan({ pricing: { ...data.pricing, note: 'memory has no price' } })] }))).toContain('memory has no price');
  });

  test('never shows unknown signals as healthy', () => {
    expect(rowText('example-legacy')).toContain('OOM kills and throttling unknown');
    expect(plain(html(readyProps()))).toContain('signals unknown for 1');
    expect(rowText('example-worker')).toMatch(/2 OOM kills 41% throttled/);
  });

  test('links the workload whose Tailoring the scan names, and says None for the others', () => {
    expect(html(readyProps())).toContain('href="/clusters/example-east/namespaces/apps/workloads/Deployment/example-api"');
    expect(rowText('example-worker')).toMatch(/None $/);
  });

  test('shows how long jobs run instead of replicas', () => {
    const job: V1Workload = { ...API, kind: 'CronJob', name: 'example-report', replicas: 0 };
    const withJobs = (...jobs: V1Workload[]) => readyProps({ workloads: [toV2(API), ...jobs.map((j) => toV2(j))] });
    expect(rowText('example-report', withJobs({ ...job, podSecondsPerDay: 30000 }))).toContain('8h 20m/day');
    expect(rowText('example-report', withJobs({ ...job, podSecondsPerDay: 0 }))).toContain('0s/day');
    expect(rowText('example-report', withJobs(job))).toContain('—');
    expect(rowText('example-api', withJobs({ ...job, podSecondsPerDay: 30000 }))).not.toContain('/day');
    expect(text(withJobs({ ...job, podSecondsPerDay: 30000 }))).toContain(RUNNING_TIME_NOTE);
    expect(text(readyProps())).not.toContain(RUNNING_TIME_NOTE);
    expect(
      text(
        readyProps({
          skipped: [{ workload: { cluster: CLUSTER, group: 'apps', namespace: 'apps', kind: 'CronJob', name: 'example-old' }, reason: 'suspended' }],
        }),
      ),
    ).toContain('Suspended');
  });

  test('lists what was skipped', () => {
    const t = plain(html(readyProps()));
    expect(t).toContain('Skipped workloads (2)');
    expect(t).toMatch(/example-old apps · Deployment Scaled to zero/);
  });

  test('a failed scan keeps the old report and says when it failed', () => {
    const t = text(readyProps({ scans: [scan({ failedAt: '2026-12-28T00:08:14Z', message: 'connection refused' })] }));
    expect(t).toContain('The last scan of example-east failed');
    expect(t).toContain('connection refused');
    expect(t).toContain('Showing the scan before it');
    expect(t).toMatch(/Net savings \$49 \/ month/);
  });

  test('names a cluster without a scan next to one with a report', () => {
    const t = text(readyProps({ scans: [scan(), { cluster: 'west', state: 'off' }] }));
    expect(t).toContain('Discovery is off for west');
    expect(t).toMatch(/Net savings \$49 \/ month/);
  });

  test('shows the scans of several clusters in one list', () => {
    const west = { ...scan({ cluster: 'west' }) };
    const t = text(
      readyProps({
        scans: [scan(), west],
        workloads: [toV2(API), toV2(API, { cluster: 'west', name: 'example-west' })],
      }),
    );
    expect(t).toContain('2 of 2 clusters scanned');
    expect(t).toContain('example-west');
    expect(t).toContain('west');
  });

  test('a failed refresh keeps the report', () => {
    const t = text(readyProps({ error: new Error('Network Error') }));
    expect(t).toContain('Refreshing it failed: Network Error');
    expect(t).toContain('example-api');
  });
});

describe('reportWarnings', () => {
  test('a complete report has none', () => expect(reportWarnings(report())).toEqual([]));

  test('names an incomplete report, a newer format and the warnings of the server', () => {
    const skipped = [...data.skipped, { namespace: 'apps', kind: 'Deployment', name: 'example-slow', reason: 'timeout' }];
    const warnings = reportWarnings(report({ partial: true, skipped, schemaVersion: 2, warnings: ['This report is out of date'] }));
    expect(warnings[0]).toContain('not complete: 1 workload could not be analyzed');
    expect(warnings[1]).toContain('newer report format');
    expect(warnings[2]).toBe('This report is out of date');
    expect(
      text(
        readyProps({
          scans: [scan({ partial: true })],
          skipped: [...skippedV2, { workload: { cluster: CLUSTER, group: 'apps', namespace: 'apps', kind: 'Deployment', name: 'example-slow' }, reason: 'timeout' }],
        }),
      ),
    ).toContain('The totals only cover the rest');
  });
});

describe('discoveryRows', () => {
  const row = (workload: object) => discoveryRows(report({ workloads: [workload] }))[0];

  test('a low confidence keeps decreases out, never increases', () => {
    expect(row(REPORTS).notCounted).toBe('all');
    expect(row({ ...REPORTS, memoryGiB: -1 }).notCounted).toBe('decreases');
    expect(row({ ...WORKER, confidence: REPORTS.confidence }).notCounted).toBeUndefined();
    expect(row(API).notCounted).toBeUndefined();
  });

  test('a container without signals makes the workload unknown', () => {
    expect(row({ ...API, signals: [API.signals![0]] }).sizing?.unknown).toBeDefined();
    expect(row(API).sizing?.unknown).toBeUndefined();
  });

  test('filters by view and by name', () => {
    const rows = discoveryRows(report(), TAILORINGS);
    const names = (...args: [Parameters<typeof filterRows>[1], string?]) => filterRows(rows, args[0], args[1] ?? '').map((r) => r.workload.name);
    expect(names('under')).toEqual([WORKER.name]);
    expect(names('lowConfidence')).toEqual([REPORTS.name]);
    expect(names('signalsUnknown')).toEqual([LEGACY.name]);
    expect(names('untailored')).toEqual([REPORTS.name, LEGACY.name, WORKER.name]);
    expect(names('all', ' DATA/ ')).toEqual([LEGACY.name]);
  });

  test('compares the values of a pod', () => {
    const [app] = containerSizes(row(API).workload);
    expect(app.values.map((v) => [v.label, v.current, v.recommended])).toEqual([
      ['CPU request', '1000m', '510m'],
      ['Memory request', '1Gi', '1Gi'],
      ['Memory limit', '2Gi', '1Gi'],
    ]);
  });
});
