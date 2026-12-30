import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { DiscoveryOffError, EndpointUnavailableError, NoDiscoveryReportError, normalizeDiscoveryReport, type DiscoveryReport, type TailoringSummary } from '@/lib/api';
import { containerSizes, discoveryRows, filterRows, reportWarnings } from '@/lib/discovery';
import { RUNNING_TIME_NOTE } from '@/lib/runningTime';
import { DISCOVERY_REPORT_RESPONSE } from '@/lib/serverContract.fixtures';
import { DiscoveryView } from './DiscoveryView';

const { data } = DISCOVERY_REPORT_RESPONSE;
const [API, REPORTS, LEGACY, WORKER] = data.workloads;
const report = (changes: object = {}) => normalizeDiscoveryReport({ ...data, ...changes });
const TAILORINGS = [{ name: 'api', namespace: 'apps', targetKind: 'Deployment', targetName: 'example-api' }] as TailoringSummary[];

const html = (query: { data?: DiscoveryReport; error?: unknown }, tailorings?: TailoringSummary[]) =>
  renderToStaticMarkup(
    <MemoryRouter>
      <DiscoveryView query={{ isLoading: false, ...query }} tailorings={tailorings} now={new Date('2026-12-29T02:08:14Z')} />
    </MemoryRouter>,
  );
const plain = (markup: string) => markup.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const text = (query: Parameters<typeof html>[0], tailorings?: TailoringSummary[]) => plain(html(query, tailorings));
const rowText = (name: string, r = report(), tailorings?: TailoringSummary[]) =>
  plain(
    html({ data: r }, tailorings)
      .split('<tr')
      .find((tr) => tr.includes(`>${name}<`))
      ?.split('</tr>')[0] ?? '',
  );

describe('without a report', () => {
  test('explains how to turn discovery on', () => {
    const t = text({ error: new DiscoveryOffError() });
    expect(t).toContain('Discovery is off');
    expect(t).toContain('--auto-discover ');
    expect(t).toContain('--auto-discover-cluster');
    expect(t).toContain('prometheus.clusterLabel');
    expect(t).toContain('metricsSource.clickhouse.clusterAttribute');
  });

  test('an older server needs an update, not a flag alone', () => {
    const t = text({ error: new EndpointUnavailableError() });
    expect(t).toContain('This Sartor server has no discovery');
    expect(t).not.toContain('Discovery is off');
  });

  test('a running first scan is not an error, a failed one is', () => {
    expect(text({ error: new NoDiscoveryReportError('the first scan has not finished yet') })).toContain('The first scan is running');
    const failed = text({ error: new NoDiscoveryReportError('the scan failed: connection refused') });
    expect(failed).toContain('the scan failed: connection refused');
    expect(failed).not.toContain('is running');
  });

  test('any other error is shown', () => {
    expect(text({ error: new Error('boom') })).toContain('boom');
  });
});

describe('the report', () => {
  test('shows net savings, prices and what the usage was compared with', () => {
    const t = text({ data: report() });
    expect(t).toContain('Scanned about 2 hours ago');
    expect(t).toMatch(/Net savings \$49 \/ month/);
    expect(t).toContain('AWS on-demand list prices for eu-west-1');
    expect(t).toContain('Usage of the last 7 days from Atelier default, compared with the last 30 days.');
    expect(t).toContain('the bill only drops when the freed capacity is removed');
  });

  test('keeps low confidence apart from the net savings', () => {
    expect(text({ data: report() })).toMatch(/Low confidence \$15 \/ month 1 workload, not counted/);
    expect(rowText('example-reports')).toMatch(/Low 34 not counted/);
    const cell = html({ data: report() })
      .split('<tr')
      .find((tr) => tr.includes('>example-reports<'))!;
    expect(cell).not.toContain('text-good">$15');
    expect(rowText('example-api')).not.toContain('not counted');
  });

  test('says so when no workload could be compared with a longer window', () => {
    const t = text({ data: report({ comparisonWindow: undefined }) });
    expect(t).toContain('No workload could be compared with a longer window');
    expect(text({ data: report() })).not.toContain('No workload could be compared');
  });

  test('without prices it shows CPU and memory only', () => {
    const strip = (o: object) => ({ ...o, cost: undefined });
    const t = text({
      data: report({ pricing: undefined, totals: { ...strip(data.totals), lowConfidence: strip(data.totals.lowConfidence) }, workloads: data.workloads.map((w) => strip(w)) }),
    });
    expect(t).toContain('There are no prices');
    expect(t).toMatch(/Low confidence 0\.40 cores · 1\.0 GiB/);
    expect(t).not.toContain('Net savings');
    expect(t).not.toContain('$');
  });

  test('shows the note of the prices', () => {
    expect(text({ data: report({ pricing: { ...data.pricing, note: 'memory has no price' } }) })).toContain('memory has no price');
  });

  test('never shows unknown signals as healthy', () => {
    expect(rowText('example-legacy')).toContain('OOM kills and throttling unknown');
    expect(text({ data: report() })).toContain('signals unknown for 1');
    expect(rowText('example-worker')).toMatch(/2 OOM kills 41% throttled/);
  });

  test('links the Tailoring, and says nothing about it while the list is unknown', () => {
    expect(html({ data: report() }, TAILORINGS)).toContain('href="/tailorings/apps/api"');
    expect(rowText('example-worker', report(), TAILORINGS)).toMatch(/None $/);
    expect(text({ data: report() })).not.toContain('None');
  });

  test('shows how long jobs run instead of replicas', () => {
    const job = { ...API, kind: 'CronJob', name: 'example-report', replicas: 0 };
    const withJobs = (...jobs: object[]) => report({ workloads: [API, ...jobs] });
    expect(rowText('example-report', withJobs({ ...job, podSecondsPerDay: 30000 }))).toContain('8h 20m/day');
    expect(rowText('example-report', withJobs({ ...job, podSecondsPerDay: 0 }))).toContain('0s/day');
    expect(rowText('example-report', withJobs(job))).toContain('—');
    expect(rowText('example-api', withJobs({ ...job, podSecondsPerDay: 30000 }))).not.toContain('/day');
    expect(text({ data: withJobs({ ...job, podSecondsPerDay: 30000 }) })).toContain(RUNNING_TIME_NOTE);
    expect(text({ data: report() })).not.toContain(RUNNING_TIME_NOTE);
    expect(text({ data: report({ skipped: [{ namespace: 'apps', kind: 'CronJob', name: 'example-old', reason: 'suspended' }] }) })).toContain('Suspended');
  });

  test('lists what was skipped', () => {
    const t = text({ data: report() });
    expect(t).toContain('Skipped workloads (2)');
    expect(t).toMatch(/example-old apps · Deployment Scaled to zero/);
  });

  test('a failed refresh keeps the report', () => {
    const t = text({ data: report(), error: new Error('Network Error') });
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
    expect(text({ data: report({ partial: true, skipped }) })).toContain('The totals only cover the rest');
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
