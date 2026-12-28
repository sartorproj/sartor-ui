import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { EndpointUnavailableError, normalizeFleet, normalizeWorkloadRow } from '@/lib/api';
import { fleetQueryFor, parseFleetView } from '@/lib/fleet';
import { FLEET_RESPONSE, FLEET_UNSUPPORTED_RESPONSE } from '@/lib/serverContract.fixtures';
import { exampleRow, increaseRow } from '@/lib/testFixtures';
import Dashboard from '@/pages/Dashboard';
import { FleetHeadline } from './FleetHeadline';
import { FLEET_UNAVAILABLE_NOTE } from './FleetOverview';
import { FleetSection } from './FleetSection';
import { TopMovers } from './TopMovers';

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

describe('FleetSection', () => {
  test('a partial report draws what arrived and shows the progress', () => {
    const timestamps = Array.from({ length: 168 }, (_, i) => 1798416000 + i * 3600);
    const requested = timestamps.map((_, i) => (i < 96 ? null : 100));
    const html = renderToStaticMarkup(<FleetSection report={report({ partial: true, dataFrom: undefined, timestamps, cpu: { requested }, memory: undefined })} />);
    expect(html).toContain('3 of 7 days so far');
    expect(html).toContain('CPU requested went from 100 cores');
    expectClean(html);
  });

  test('explains missing values, an unsupported source, an empty window and a failure', () => {
    expect(text(renderToStaticMarkup(<FleetSection report={report()} />))).toContain('Some values could not be read: Memory average usage.');
    expect(renderToStaticMarkup(<FleetSection report={normalizeFleet(FLEET_UNSUPPORTED_RESPONSE.data)} />)).toContain('does not provide totals over all workloads');
    expect(renderToStaticMarkup(<FleetSection report={report({ cpu: {}, memory: {} })} />)).toContain('No requests or usage recorded');
    const failed = renderToStaticMarkup(<FleetSection error={new Error('no Atelier found')} onRetry={() => {}} />);
    expect(failed).toContain('no Atelier found');
    expect(failed).toContain('Retry');
    expect(renderToStaticMarkup(<FleetSection report={report()} error={new Error('timed out')} />)).toContain('The last refresh failed');
  });
});

describe('FleetHeadline', () => {
  test('compares requests with the start of the window, green for a decrease', () => {
    const html = renderToStaticMarkup(<FleetHeadline report={report()} />);
    expect(html).toContain('−18.5%');
    expect(html).toContain('text-good');
    expect(html).toContain('average over the last hour');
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

  test('says when there is nothing to change', () => {
    expect(render({ data: { rows: [], total: 0, truncated: false }, isLoading: false })).toContain('No open recommendation changes requested CPU.');
  });
});
