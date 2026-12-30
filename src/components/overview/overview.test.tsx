import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { EndpointUnavailableError, normalizeFleet, normalizeWorkloadRow } from '@/lib/api';
import { fleetQueryFor, parseFleetView } from '@/lib/fleet';
import { FLEET_RESPONSE, FLEET_UNSUPPORTED_RESPONSE } from '@/lib/serverContract.fixtures';
import { RUNNING_TIME_NOTE } from '@/lib/runningTime';
import { exampleRow, increaseRow, jobRow } from '@/lib/testFixtures';
import Dashboard from '@/pages/Dashboard';
import { FleetHeadline } from './FleetHeadline';
import { FLEET_UNAVAILABLE_NOTE } from './FleetOverview';
import { FleetSection } from './FleetSection';
import { MergedChanges } from './MergedChanges';
import { TopMovers } from './TopMovers';
import { TrendSection } from './TrendSection';

const page = (client: QueryClient, url = '/') =>
  renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        <Dashboard />
      </MemoryRouter>
    </QueryClientProvider>,
  );

const text = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

function expectClean(html: string) {
  expect(text(html)).not.toMatch(/\b(NaN|undefined|null|Infinity)\b|\[object Object\]/);
}

const report = (over: Record<string, unknown> = {}) => normalizeFleet({ ...FLEET_RESPONSE.data, ...over });
const view = parseFleetView(new URLSearchParams());
const rows = [exampleRow(), increaseRow('example-db', 0.5, 1)].map(normalizeWorkloadRow);

describe('Overview page', () => {
  test('shows the charts, movers, counts and connections', () => {
    const client = new QueryClient();
    client.setQueryData(['analytics-fleet', fleetQueryFor(view)], report());
    client.setQueryData(['analytics-workloads-scan'], { rows, total: rows.length, truncated: false });
    client.setQueryData(['dashboard-stats'], { totalTailorings: 42, activeTailorings: 40, pausedTailorings: 2, openPRs: 3, mergedPRs: 7, closedPRs: 1, ignoredPRs: 0, totalFitProfiles: 5 });
    client.setQueryData(['atelier'], { prometheusConnected: true, gitProviderConnected: false, managedTailorings: 42 });
    const html = page(client);
    expect(html).toContain('Workloads with a Tailoring (142)');
    expect(html).toContain('CPU requested went from 121 cores');
    expect(html).toContain('Top movers');
    expect(html).toContain('Total Tailorings');
    expect(html).toContain('Disconnected');
    expect(html.indexOf('Requests and usage')).toBeLessThan(html.indexOf('Total Tailorings'));
    expectClean(html);
  });

  test('names the metrics source in use, with its own status', () => {
    const client = new QueryClient();
    const shown = (atelier: Record<string, unknown>) => {
      client.setQueryData(['atelier'], { gitProviderConnected: true, managedTailorings: 2, ...atelier });
      return text(page(client));
    };
    const clickhouse = { type: 'clickhouse', url: 'https://clickhouse.example.com:8443', preset: 'otel' };
    const connected = shown({ prometheusConnected: false, metricsSource: { ...clickhouse, connected: true } });
    expect(connected).toMatch(/ClickHouse\s+Connected/);
    expect(connected).not.toContain('Prometheus');
    expect(connected).not.toContain('Disconnected');
    expect(shown({ prometheusConnected: true, metricsSource: { ...clickhouse, connected: false } })).toMatch(/ClickHouse\s+Disconnected/);
    expect(shown({ prometheusConnected: true })).toMatch(/Prometheus\s+Connected/);
    expect(shown({ prometheusConnected: false })).toMatch(/Prometheus\s+Disconnected/);
  });

  test('an older server keeps the counts and connections, without charts', () => {
    const client = new QueryClient({ defaultOptions: { queries: { retryOnMount: false } } });
    const query = client.getQueryCache().build(client, { queryKey: ['analytics-fleet', fleetQueryFor(view)] });
    query.setState({ status: 'error', error: new EndpointUnavailableError(), fetchStatus: 'idle' });
    client.setQueryData(['dashboard-stats'], { totalTailorings: 42 });
    client.setQueryData(['atelier'], { prometheusConnected: true, gitProviderConnected: true, managedTailorings: 42 });
    const html = page(client);
    expect(html).toContain(FLEET_UNAVAILABLE_NOTE);
    expect(html).not.toContain('Requests and usage</h2>');
    expect(html).toContain('Total Tailorings');
    expect(html).toContain('Atelier Configuration');
    expectClean(html);
  });

  test('without any Tailoring it shows all workloads and says so', () => {
    const client = new QueryClient();
    client.setQueryData(['analytics-fleet', fleetQueryFor(view)], report({ workloads: 0 }));
    client.setQueryData(['analytics-fleet', fleetQueryFor(view, 'all')], report({ workloads: 0, scope: 'all' }));
    const html = page(client);
    expect(html).toContain('No workload has a Tailoring yet, so this shows all workloads.');
    expect(html).toMatch(/aria-pressed="true"[^>]*>All workloads/);
    const picked = page(client, '/?scope=managed');
    expect(picked).toMatch(/aria-pressed="true"[^>]*>Workloads with a Tailoring/);
  });

  test('says that it is reading while nothing has arrived', () => {
    const html = page(new QueryClient());
    expect(html).toContain('The first load of a large fleet can take a minute.');
    expectClean(html);
  });
});

const inRouter = (node: React.ReactNode) => renderToStaticMarkup(<MemoryRouter>{node}</MemoryRouter>);

const events = (n: number, over: Record<string, unknown> = {}) =>
  Array.from({ length: n }, (_, i) => ({ ...FLEET_RESPONSE.data.events[0], tailoring: `example-${i}`, number: i + 1, ...over }));

describe('MergedChanges', () => {
  test('links each change to its Tailoring and its pull request', () => {
    const html = inRouter(<MergedChanges report={report()} />);
    expect(html).toContain('href="/tailorings/apps/example-api"');
    expect(html).toContain('href="https://github.com/example/apps/pull/12"');
    expect(html).toContain('PR #12');
    expect(html).toContain('1 pull or merge request of Sartor merged');
    expect(html).not.toContain('After rollout');
    expectClean(html);
  });

  test('shows a dash for an unknown size, and what was seen after the rollout', () => {
    const html = inRouter(<MergedChanges report={report({ events: events(1, { cpuCores: undefined, verification: 'AwaitingRollout', provider: 'gitlab' }) })} />);
    expect(html).toContain('The size of this change was not recorded');
    expect(html).toContain('Awaiting rollout');
    expect(html).toContain('MR !1');
    expectClean(html);
  });

  test('keeps thousands of changes short', () => {
    const html = inRouter(<MergedChanges report={report({ events: events(3228) })} />);
    expect(html.match(/<tr/g)?.length).toBe(7);
    expect(html).toContain('Show 50 more of 3,222');
  });

  test('says when changes can be missing, when none merged, and is left out for an older server', () => {
    expect(inRouter(<MergedChanges report={report({ eventsFrom: '2026-12-28T13:05:00Z' })} />)).toContain('earlier ones can be missing');
    expect(inRouter(<MergedChanges report={report({ events: [], eventsFrom: undefined })} />)).toContain('Nothing merged in this window.');
    expect(inRouter(<MergedChanges report={report({ events: undefined })} />)).toBe('');
  });
});

describe('TopMovers with prices', () => {
  test('have their savings per month', () => {
    const rows = [exampleRow({ cost: { reclaimablePerHour: 1, increasePerHour: 0, netPerHour: 1, reclaimablePerMonth: 730, increasePerMonth: 0, netPerMonth: 730 } })];
    const html = inRouter(<TopMovers scan={{ data: { rows, total: 1, truncated: false, pricing: { currency: 'EUR' } }, isLoading: false }} view={{ window: '168h', clusters: [], namespaces: [] }} />);
    expect(html).toContain('Savings / month');
    expect(html).toContain('€730');
  });
});

describe('monthly savings', () => {
  const headline = (r: ReturnType<typeof report>, openPerMonth?: number) => text(renderToStaticMarkup(<FleetHeadline report={r} pricing={r.savings?.pricing} openPerMonth={openPerMonth} />));

  test('show what was merged and what is still recommended, in the currency of the prices', () => {
    expect(headline(report(), 1663.5)).toContain('$894');
    expect(headline(report(), 1663.5)).toContain('$1,664 more recommended');
    const savings = { ...FLEET_RESPONSE.data.savings, pricing: { source: 'opencost', cpuPricePerCoreHour: 0.03 } };
    expect(headline(report({ savings }))).toContain('894');
    expect(headline(report({ savings }))).not.toContain('$');
  });

  test('are zero before anything merged, and left out without a price', () => {
    expect(headline(report({ events: [], savings: undefined }), 12)).toContain('0 merged 12.0 more recommended');
    const unpriced = { ...FLEET_RESPONSE.data.savings, costPerMonth: undefined, pricing: undefined };
    expect(headline(report({ savings: unpriced }))).not.toContain('Monthly savings');
    expect(text(renderToStaticMarkup(<TrendSection report={report({ savings: unpriced })} />))).not.toContain('Monthly savings');
  });

  test('have a trend that says which prices it uses', () => {
    const html = text(renderToStaticMarkup(<TrendSection report={report()} />));
    expect(html).toContain('$894 a month');
    expect(html).toContain('uses today’s prices');
  });
});

describe('verified savings', () => {
  const verifiedEvents = [
    { ...FLEET_RESPONSE.data.events[0], verification: 'Verified', rolledOutAt: '2026-12-28T13:10:00Z' },
    { ...FLEET_RESPONSE.data.events[0], tailoring: 'example-web', cpuCores: -10, memoryGiB: -8, verification: 'Observing' },
  ];
  const verified = report({ events: verifiedEvents, savings: { ...FLEET_RESPONSE.data.savings, basis: 'verified' } });
  const page = (r: ReturnType<typeof report>) => text(inRouter(<><FleetHeadline report={r} pricing={r.savings?.pricing} /><TrendSection report={r} /></>));

  test('are called verified, while the merged changes keep their full size', () => {
    const html = page(verified);
    expect(html).toContain('−32.3 cores · −90.0 GiB');
    expect(html).toContain('$894 verified');
    expect(html).toContain('Monthly savings from verified merges');
    expect(html).toContain('CPU freed by verified merges');
    expect(html).toContain('22.3 cores less requested');
    expect(html).toContain('Regressed and reverted changes do not count');
    expect(html).not.toContain('$894 merged');
    expect(html).not.toContain('deployed yet');
  });

  test('are not claimed by a server that counts from the merge', () => {
    const html = page(report());
    expect(html).toContain('$894 merged');
    expect(html).toContain('Memory freed by merges');
    expect(html).not.toMatch(/verified/i);
  });

  test('each merge shows its phase', () => {
    const html = inRouter(<MergedChanges report={verified} />);
    expect(html).toContain('After rollout');
    expect(html).toContain('>Verified<');
    expect(html).toContain('>Observing<');
    expect(html).toContain('−10.0 cores');
  });
});

describe('TrendSection', () => {
  test('shows what merges freed and the efficiency', () => {
    const html = text(renderToStaticMarkup(<TrendSection report={report()} />));
    expect(html).toContain('22.3 cores less requested');
    expect(html).toContain('82.0 GiB less requested');
    expect(html).toContain('CPU 40.6%');
    expect(html).toContain('whether or not the change is deployed yet');
    expectClean(html);
  });

  test('without recorded changes only the efficiency is left', () => {
    const html = renderToStaticMarkup(<TrendSection report={report({ savings: undefined })} />);
    expect(html).not.toContain('freed by merges');
    expect(html).toContain('Efficiency');
    expect(renderToStaticMarkup(<TrendSection report={report({ savings: undefined, cpu: {}, memory: {} })} />)).toBe('');
  });
});

describe('FleetSection', () => {
  test('markers are buttons that name the change', () => {
    const html = inRouter(<FleetSection report={report({ events: events(3, { time: '2026-12-28T12:10:00Z', cpuCores: -4 }) })} />);
    expect(html).toMatch(/<button[^>]*aria-label="[^"]*: 3 merged, −12\.0 cores"/);
    expect(html).toContain('Recommended');
    expect(renderToStaticMarkup(<FleetSection report={report({ events: undefined, cpu: { requested: [1, 1, 1] }, memory: undefined })} />)).not.toContain('Recommended');
  });

  test('a partial report draws what arrived and shows the progress', () => {
    const timestamps = Array.from({ length: 168 }, (_, i) => 1798416000 + i * 3600);
    const requested = timestamps.map((_, i) => (i < 96 ? null : 100));
    const html = inRouter(<FleetSection report={report({ partial: true, dataFrom: undefined, timestamps, cpu: { requested }, memory: undefined })} />);
    expect(html).toContain('3 of 7 days so far');
    expect(html).toContain('CPU requested went from 100 cores');
    expectClean(html);
  });

  test('explains missing values, an unsupported source, an empty window and a failure', () => {
    expect(text(inRouter(<FleetSection report={report()} />))).toContain('Some values could not be read: Memory average usage.');
    expect(renderToStaticMarkup(<FleetSection report={normalizeFleet(FLEET_UNSUPPORTED_RESPONSE.data)} />)).toContain('does not provide totals over all workloads');
    expect(renderToStaticMarkup(<FleetSection report={report({ cpu: {}, memory: {} })} />)).toContain('No requests or usage recorded');
    const failed = renderToStaticMarkup(<FleetSection error={new Error('no Atelier found')} onRetry={() => {}} />);
    expect(failed).toContain('no Atelier found');
    expect(failed).toContain('Retry');
    expect(inRouter(<FleetSection report={report()} error={new Error('timed out')} />)).toContain('The last refresh failed');
  });
});

describe('FleetHeadline', () => {
  test('compares requests with the start of the window, green for a decrease', () => {
    const html = renderToStaticMarkup(<FleetHeadline report={report()} />);
    expect(html).toContain('−18.5%');
    expect(html).toContain('text-good');
    expect(html).toContain('35.3% used');
    expect(html).toContain('−22.3 cores · −82.0 GiB');
    expectClean(html);
  });

  test('gives no change while older days are missing', () => {
    const html = renderToStaticMarkup(<FleetHeadline report={report({ partial: true, cpu: { requested: [null, 5, 4] }, memory: { requested: [null, 5, 4] } })} />);
    expect(html).toContain('reading older days…');
    expect(html).not.toContain('%');
    expectClean(html);
  });
});

describe('TopMovers', () => {
  const render = (scan: Parameters<typeof TopMovers>[0]['scan'], v = view) =>
    renderToStaticMarkup(
      <MemoryRouter>
        <TopMovers scan={scan} view={v} />
      </MemoryRouter>,
    );

  test('links each workload to its Tailoring and keeps the filters for Analytics', () => {
    const html = render({ data: { rows, total: 2, truncated: false }, isLoading: false }, { ...view, namespaces: [rows[0].workloadNamespace] });
    expect(html).toContain(`href="/tailorings/${rows[0].namespace}/${rows[0].tailoring}"`);
    expect(html).toContain(`href="/analytics?namespace=${rows[0].workloadNamespace}"`);
    expectClean(html);
  });

  test('shows how long jobs run, with the explanation, and nothing of it without jobs', () => {
    const data = (r: typeof rows) => ({ data: { rows: r, total: r.length, truncated: false }, isLoading: false });
    const html = render(data([...rows, normalizeWorkloadRow(jobRow(133200))]));
    expect(html).toContain('title="1.5 pods on average">37h/day<');
    expect(html).toContain(RUNNING_TIME_NOTE);
    expectClean(html);
    const others = render(data(rows));
    expect(others).not.toContain('/day');
    expect(others).not.toContain(RUNNING_TIME_NOTE);
  });

  test('says when there is nothing to change', () => {
    expect(render({ data: { rows: [], total: 0, truncated: false }, isLoading: false })).toContain('No open recommendation changes requested CPU.');
  });
});
