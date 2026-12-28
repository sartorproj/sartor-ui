import { afterAll, describe, expect, test } from 'bun:test';
import { workloadsBody } from './testFixtures';

let lastQuery: URLSearchParams | undefined;
let lastPath: string | undefined;
let queries: URLSearchParams[] = [];
let respond: (url: URL) => Response = () => Response.json(workloadsBody([]));
const server = Bun.serve({
  port: 0,
  fetch(req) {
    const url = new URL(req.url);
    lastQuery = url.searchParams;
    lastPath = url.pathname;
    queries.push(url.searchParams);
    return respond(url);
  },
});
afterAll(() => {
  server.stop(true);
});

process.env.VITE_API_URL = server.url.origin;
const {
  default: axiosInstance,
  apiClient,
  BadRequestError,
  EndpointUnavailableError,
  normalizeAutoscalerKinds,
  normalizeWorkloadRow,
  normalizeWorkloadSavings,
} = await import('./api');
const { DEFAULT_VIEW_STATE, workloadsApiParams } = await import('./workloadQuery');
axiosInstance.defaults.baseURL = server.url.origin;

// The example rows of the server's API reference.
const included = {
  cluster: 'example-cluster',
  namespace: 'example-namespace',
  tailoring: 'example-app',
  workloadKind: 'Deployment',
  workloadName: 'example-app',
  workloadNamespace: 'example-namespace',
  included: true,
  excludedReason: null,
  replicas: 3,
  direction: 'over',
  cpu: {
    currentPerPodCores: 1,
    recommendedPerPodCores: 0.5,
    totalRequestedCores: 3,
    totalRecommendedCores: 1.5,
    reclaimableCores: 1.5,
    increaseCores: 0,
    netCores: 1.5,
    netPercent: 50,
  },
  memory: {
    currentPerPodGiB: 1,
    recommendedPerPodGiB: 0.5,
    totalRequestedGiB: 3,
    totalRecommendedGiB: 1.5,
    reclaimableGiB: 1.5,
    increaseGiB: 0,
    netGiB: 1.5,
    netPercent: 50,
  },
  cost: { reclaimablePerHour: 0.0675, increasePerHour: 0, netPerHour: 0.0675, reclaimablePerMonth: 49.275, increasePerMonth: 0, netPerMonth: 49.275 },
  autoscalerKinds: ['HPA'],
  autoscalerConflicts: 0,
};
const excluded = {
  cluster: 'example-cluster',
  namespace: 'example-namespace',
  tailoring: 'example-worker',
  workloadKind: 'Deployment',
  workloadName: 'example-worker',
  workloadNamespace: 'example-namespace',
  included: false,
  excludedReason: 'noReplicas',
  replicas: null,
  direction: null,
  cpu: null,
  memory: null,
  autoscalerKinds: ['KEDA', 'VPA'],
  autoscalerConflicts: 1,
};

describe('normalizeWorkloadRow', () => {
  test('keeps an included row as the server sent it', () => {
    expect(normalizeWorkloadRow(included)).toEqual(included as never);
  });

  test('keeps an excluded row with null cpu, memory, replicas and direction', () => {
    expect(normalizeWorkloadRow(excluded)).toEqual(excluded as never);
  });

  test('replaces garbage in every field with empty values', () => {
    const row = normalizeWorkloadRow({
      cluster: { a: 1 },
      namespace: 42,
      tailoring: ['x'],
      workloadKind: null,
      workloadName: '   ',
      workloadNamespace: true,
      included: 'true',
      excludedReason: { reason: 'x' },
      replicas: -4,
      direction: 'sideways',
      cpu: { currentPerPodCores: 'abc', netCores: Infinity, netPercent: '12.5', totalRequestedCores: {} },
      memory: 'lots',
      cost: [1, 2],
      autoscalerKinds: 'HPA',
      autoscalerConflicts: 'many',
    });
    expect(row).toEqual({
      cluster: '',
      namespace: '',
      tailoring: '',
      workloadKind: '',
      workloadName: '',
      workloadNamespace: '',
      included: false,
      excludedReason: null,
      replicas: null,
      direction: null,
      cpu: {
        currentPerPodCores: null,
        recommendedPerPodCores: null,
        totalRequestedCores: null,
        totalRecommendedCores: null,
        reclaimableCores: null,
        increaseCores: null,
        netCores: null,
        netPercent: 12.5,
      },
      memory: null,
      autoscalerKinds: [],
      autoscalerConflicts: 0,
    });
  });

  test.each([[null], [undefined], ['x'], [7], [[]]])('a row that is %p becomes an empty excluded row', (raw) => {
    const row = normalizeWorkloadRow(raw);
    expect(row.included).toBe(false);
    expect(row.cpu).toBeNull();
    expect(JSON.stringify(row)).not.toMatch(/NaN|Infinity|\[object/);
  });

  test('rounds replicas and keeps very large and very small numbers', () => {
    const row = normalizeWorkloadRow({ ...included, replicas: 2.6, cpu: { ...included.cpu, netCores: 1e300, currentPerPodCores: 1e-9 } });
    expect(row.replicas).toBe(3);
    expect(row.cpu?.netCores).toBe(1e300);
    expect(row.cpu?.currentPerPodCores).toBe(1e-9);
  });
});

describe('normalizeAutoscalerKinds', () => {
  test('orders known kinds like the server, canonicalizes case and drops duplicates and garbage', () => {
    expect(normalizeAutoscalerKinds(['vpa', 'Custom', 'HPA', 'hpa', 3, null, { k: 1 }, '', 'keda'])).toEqual(['HPA', 'KEDA', 'VPA', 'Custom']);
    expect(normalizeAutoscalerKinds('HPA')).toEqual([]);
  });
});

describe('normalizeWorkloadSavings', () => {
  test('keeps the server shape', () => {
    const report = normalizeWorkloadSavings({
      ...workloadsBody([included, excluded]).data,
      pricing: { cpuPricePerCoreHour: 0.04, memPricePerGiBHour: 0.005 },
    });
    expect(report.workloads).toHaveLength(2);
    expect(report.total).toBe(2);
    expect(report.nextOffset).toBeNull();
    expect(report.order).toBe('desc');
    expect(report.totals.cpu.netPercent).toBe(50);
    expect(report.pricing).toEqual({ cpuPricePerCoreHour: 0.04, memPricePerGiBHour: 0.005 });
  });

  test.each([[null], [undefined], ['garbage'], [42], [[]], [{ workloads: 'nope', total: 'x', limit: -1, offset: {}, nextOffset: 'y', order: 'up' }]])(
    'returns an empty report for %p',
    (raw) => {
      const report = normalizeWorkloadSavings(raw);
      expect(report.workloads).toEqual([]);
      expect(report.total).toBe(0);
      expect(report.offset).toBe(0);
      expect(report.limit).toBe(50);
      expect(report.nextOffset).toBeNull();
      expect(report.order).toBe('asc');
      expect(report.totals.cpu.netCores).toBe(0);
    },
  );

  test('a total below the rows on the page is raised to them', () => {
    const report = normalizeWorkloadSavings({ workloads: [included, included], total: 0, offset: 100 });
    expect(report.total).toBe(102);
  });

  test('a nextOffset that does not advance is dropped and the limit is capped', () => {
    expect(normalizeWorkloadSavings({ offset: 50, nextOffset: 50 }).nextOffset).toBeNull();
    expect(normalizeWorkloadSavings({ offset: 0, nextOffset: 50.2 }).nextOffset).toBe(50);
    expect(normalizeWorkloadSavings({ limit: 10_000 }).limit).toBe(500);
  });
});

describe('apiClient.getWorkloadSavings', () => {
  test('requests the workloads endpoint with repeated list parameters', async () => {
    respond = () => Response.json(workloadsBody([included]));
    const params = workloadsApiParams({
      ...DEFAULT_VIEW_STATE,
      clusters: ['example-cluster-a', 'example-cluster-b'],
      directions: ['over', 'mixed'],
      autoscalers: ['none'],
      conflicts: true,
      included: false,
      search: 'example',
      offset: 50,
    });
    const report = await apiClient.getWorkloadSavings(params);
    expect(lastPath).toBe('/api/v1/analytics/savings/workloads');
    expect(lastQuery?.getAll('cluster')).toEqual(['example-cluster-a', 'example-cluster-b']);
    expect(lastQuery?.getAll('direction')).toEqual(['over', 'mixed']);
    expect(lastQuery?.get('autoscalerKind')).toBe('none');
    expect(lastQuery?.get('conflicts')).toBe('true');
    expect(lastQuery?.get('included')).toBe('false');
    expect(lastQuery?.get('search')).toBe('example');
    expect(lastQuery?.get('sort')).toBe('cpu.netCores');
    expect(lastQuery?.get('order')).toBe('desc');
    expect(lastQuery?.get('limit')).toBe('50');
    expect(lastQuery?.get('offset')).toBe('50');
    expect(report.workloads[0].workloadName).toBe('example-app');
  });

  test('a plain 404 from an older server is EndpointUnavailableError', async () => {
    respond = () => new Response('404 page not found\n', { status: 404 });
    const err = await apiClient.getWorkloadSavings(new URLSearchParams()).catch((e) => e);
    expect(err).toBeInstanceOf(EndpointUnavailableError);
  });

  test('a 400 is a BadRequestError with the server message', async () => {
    respond = () => Response.json({ success: false, error: 'invalid sort "x": must be one of cluster, namespace' }, { status: 400 });
    const err = await apiClient.getWorkloadSavings(new URLSearchParams()).catch((e) => e);
    expect(err).toBeInstanceOf(BadRequestError);
    expect(err.message).toBe('invalid sort "x": must be one of cluster, namespace');
  });

  test('a 400 without a body is still a BadRequestError', async () => {
    respond = () => new Response('', { status: 400 });
    const err = await apiClient.getWorkloadSavings(new URLSearchParams()).catch((e) => e);
    expect(err).toBeInstanceOf(BadRequestError);
  });

  test('a server error is a regular error', async () => {
    respond = () => Response.json({ success: false, error: 'listing Tailorings failed' }, { status: 500 });
    const err = await apiClient.getWorkloadSavings(new URLSearchParams()).catch((e) => e);
    expect(err).not.toBeInstanceOf(BadRequestError);
    expect(err).not.toBeInstanceOf(EndpointUnavailableError);
    expect(err.message).toBe('listing Tailorings failed');
  });
});

describe('apiClient.scanWorkloadSavings', () => {
  const pages = (total: number) => (url: URL) => {
    const offset = Number(url.searchParams.get('offset'));
    const limit = Number(url.searchParams.get('limit'));
    const n = Math.max(0, Math.min(limit, total - offset));
    const rows = Array.from({ length: n }, (_, i) => ({ ...included, tailoring: `example-app-${offset + i}` }));
    const next = offset + n < total ? offset + n : null;
    return Response.json(workloadsBody(rows, { total, offset, limit, nextOffset: next }));
  };

  test('reads every page', async () => {
    queries = [];
    respond = pages(1200);
    const scan = await apiClient.scanWorkloadSavings();
    expect(scan.rows).toHaveLength(1200);
    expect(scan.total).toBe(1200);
    expect(scan.truncated).toBe(false);
    expect(queries.map((q) => q.get('offset'))).toEqual(['0', '500', '1000']);
    expect(queries.every((q) => q.get('limit') === '500' && q.get('sort') === 'cluster')).toBe(true);
  });

  test('stops at the cap and reports the scan as truncated', async () => {
    respond = pages(1200);
    const scan = await apiClient.scanWorkloadSavings(600);
    expect(scan.rows).toHaveLength(600);
    expect(scan.total).toBe(1200);
    expect(scan.truncated).toBe(true);
  });

  test('stops when a page is empty even if the server claims more', async () => {
    queries = [];
    respond = () => Response.json(workloadsBody([], { total: 10, nextOffset: 500 }));
    const scan = await apiClient.scanWorkloadSavings();
    expect(queries).toHaveLength(1);
    expect(scan.rows).toEqual([]);
    expect(scan.truncated).toBe(true);
  });

  test('an empty result', async () => {
    respond = () => Response.json(workloadsBody([]));
    expect(await apiClient.scanWorkloadSavings()).toEqual({ rows: [], total: 0, truncated: false });
  });
});
