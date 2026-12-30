import { afterAll, describe, expect, test } from 'bun:test';
import { AxiosError } from 'axios';
import type { FleetQuery } from './api';

let lastQuery: URLSearchParams | undefined;
let lastPath: string | undefined;
// Response for /api/v1/prometheus/forecast; every other path answers like the metrics endpoint.
let forecastResponse: () => Response = () => Response.json({ success: true, data: {} });
// Response for /api/v1/analytics/*.
let analyticsResponse: () => Response = () => Response.json({ success: true, data: {} });
// Response for /api/v1/prometheus/metrics and any other path.
let metricsResponse: () => Response = () => Response.json({ success: true, data: [{ timestamp: 1, value: 2 }] });
// Response for /api/v1/tailorings/{namespace}/{name}.
let tailoringResponse: () => Response = () => Response.json({ success: true, data: {} });
// Response for /api/v1/discovery/report.
let discoveryResponse: () => Response = () => Response.json({ success: true, data: {} });
const server = Bun.serve({
  port: 0,
  fetch(req) {
    const url = new URL(req.url);
    lastQuery = url.searchParams;
    lastPath = url.pathname;
    if (url.pathname === '/api/v1/prometheus/forecast') return forecastResponse();
    if (url.pathname.startsWith('/api/v1/analytics/')) return analyticsResponse();
    if (url.pathname === '/api/v1/discovery/report') return discoveryResponse();
    if (url.pathname.startsWith('/api/v1/tailorings/')) return tailoringResponse();
    return metricsResponse();
  },
});
afterAll(() => {
  server.stop(true);
});

// The API base URL is read when the module loads, so import it after the stub server is up.
process.env.VITE_API_URL = server.url.origin;
const {
  default: axiosInstance,
  apiClient,
  DiscoveryOffError,
  EndpointUnavailableError,
  ForecastUnavailableError,
  forecastError,
  forecastParams,
  embeddedExplanation,
  NoDiscoveryReportError,
  normalizeDiscoveryReport,
  normalizeExplanation,
  normalizeFleet,
  normalizeSavings,
  normalizeTopGains,
  normalizeUsageSeries,
  prometheusMetricsParams,
  tailoringAnalysisState,
  tailoringMetricsTarget,
} = await import('./api');
const {
  DISCOVERY_REPORT_RESPONSE,
  EMBEDDED_EXPLANATION,
  EXPLANATION_NOT_ANALYZED_RESPONSE,
  EXPLANATION_NOT_RECORDED_RESPONSE,
  EXPLANATION_OLDER_SERVER_ERROR,
  EXPLANATION_RESPONSE,
  EXPLANATION_SPARSE_RESPONSE,
  FLEET_RESPONSE,
  FLEET_UNSUPPORTED_RESPONSE,
  LEGACY_USAGE_RESPONSE,
  USAGE_SERIES_MEMORY_RESPONSE,
  USAGE_SERIES_NO_SAMPLES_RESPONSE,
  USAGE_SERIES_RESPONSE,
} = await import('./serverContract.fixtures');
// Another test file may have loaded the module first, with the default base URL.
axiosInstance.defaults.baseURL = server.url.origin;
type Tailoring = import('./api').Tailoring;

const tailoring = (target: Tailoring['spec']['target'], namespace = 'example-system'): Tailoring => ({
  metadata: { name: 'example-tailoring', namespace, creationTimestamp: '2026-01-01T00:00:00Z' },
  spec: {
    target,
    fitProfileRef: { name: 'balanced' },
    writeBack: { repository: 'example/repo', path: 'deploy.yaml', type: 'raw' },
    paused: false,
  },
  status: {},
});

const base = {
  namespace: 'default',
  podNamePrefix: 'example-app',
  containerName: 'app',
  resourceType: 'memory',
} as const;

const params = (window?: string, target?: { cluster?: string; kind?: string; component?: string }) =>
  prometheusMetricsParams(base.namespace, base.podNamePrefix, base.containerName, base.resourceType, window, target);

describe('prometheusMetricsParams', () => {
  test('passes cluster and kind when the target has them', () => {
    expect(params('1h', { cluster: 'example-cluster', kind: 'StatefulSet' })).toEqual({
      ...base,
      window: '1h',
      cluster: 'example-cluster',
      kind: 'StatefulSet',
    });
  });

  test.each(['Deployment', 'StatefulSet', 'DaemonSet'])('passes kind %s', (kind) => {
    expect(params('1h', { kind }).kind).toBe(kind);
  });

  test.each([
    ['no target', undefined],
    ['an empty target', {}],
    ['empty strings', { cluster: '', kind: '' }],
  ])('omits cluster and kind for %s', (_, target) => {
    const result = params(undefined, target);
    expect(result).toEqual({ ...base });
    expect('cluster' in result).toBe(false);
    expect('kind' in result).toBe(false);
    expect('window' in result).toBe(false);
  });

  test('passes the component when the target has one', () => {
    expect(params('1h', { kind: 'Elasticsearch', component: 'hot' })).toEqual({ ...base, window: '1h', kind: 'Elasticsearch', component: 'hot' });
    expect('component' in params('1h', { kind: 'Elasticsearch', component: '' })).toBe(false);
  });

  test('omits cluster but keeps kind when the target has no cluster', () => {
    const result = params('6h', { kind: 'DaemonSet' });
    expect(result).toEqual({ ...base, window: '6h', kind: 'DaemonSet' });
    expect('cluster' in result).toBe(false);
  });

  test('omits kind but keeps cluster when the target has no kind', () => {
    const result = params('1h', { cluster: 'example-cluster' });
    expect(result).toEqual({ ...base, window: '1h', cluster: 'example-cluster' });
    expect('kind' in result).toBe(false);
  });
});

describe('apiClient.getPrometheusMetrics', () => {
  test('sends cluster and kind as query parameters', async () => {
    const data = await apiClient.getPrometheusMetrics('default', 'example-app', 'app', 'cpu', '1h', {
      cluster: 'example-cluster',
      kind: 'StatefulSet',
    });
    expect(data).toEqual({ points: [{ timestamp: 1, value: 2 }], podCount: [] });
    expect(data.aggregation).toBeUndefined();
    expect(Object.fromEntries(lastQuery!)).toEqual({
      namespace: 'default',
      podNamePrefix: 'example-app',
      containerName: 'app',
      resourceType: 'cpu',
      window: '1h',
      cluster: 'example-cluster',
      kind: 'StatefulSet',
    });
  });

  test('sends no cluster parameter for a target without one', async () => {
    await apiClient.getPrometheusMetrics('default', 'example-app', 'app', 'memory', '1h', { kind: 'Deployment' });
    expect(lastQuery!.has('cluster')).toBe(false);
    expect(lastQuery!.get('kind')).toBe('Deployment');
  });

  test('keeps the previous request shape when no target is given', async () => {
    await apiClient.getPrometheusMetrics('default', 'example-app', 'app', 'memory');
    expect(Object.fromEntries(lastQuery!)).toEqual({
      namespace: 'default',
      podNamePrefix: 'example-app',
      containerName: 'app',
      resourceType: 'memory',
    });
  });
});

describe('tailoringMetricsTarget', () => {
  test('uses the target namespace when it differs from the Tailoring namespace', () => {
    expect(
      tailoringMetricsTarget(
        tailoring({ kind: 'StatefulSet', name: 'example-app', namespace: 'example-apps', cluster: 'example-cluster' }),
      ),
    ).toEqual({ namespace: 'example-apps', name: 'example-app', cluster: 'example-cluster', kind: 'StatefulSet' });
  });

  test('uses the target namespace when it matches the Tailoring namespace', () => {
    const target = tailoringMetricsTarget(
      tailoring({ kind: 'Deployment', name: 'example-app', namespace: 'example-apps' }, 'example-apps'),
    );
    expect(target.namespace).toBe('example-apps');
  });

  test.each([
    ['unset', undefined],
    ['empty', ''],
  ])('falls back to the Tailoring namespace when the target namespace is %s', (_, namespace) => {
    const target = tailoringMetricsTarget(tailoring({ kind: 'DaemonSet', name: 'example-agent', namespace }));
    expect(target).toEqual({ namespace: 'example-system', name: 'example-agent', cluster: undefined, kind: 'DaemonSet' });
  });
});

describe('metrics requests for a Tailoring', () => {
  test('usage and forecast ask for the component of the target', async () => {
    const target = tailoringMetricsTarget(tailoring({ kind: 'Elasticsearch', name: 'example-logs', component: 'hot' }));
    await apiClient.getPrometheusMetrics(target.namespace, target.name, 'elasticsearch', 'cpu', '1h', target, 'max');
    expect(lastQuery!.get('component')).toBe('hot');
    expect(forecastParams(target.namespace, target.name, 'elasticsearch', 'cpu', '1h', target).component).toBe('hot');
  });

  const crossNamespace = tailoring({
    kind: 'StatefulSet',
    name: 'example-app',
    namespace: 'example-apps',
    cluster: 'example-cluster',
  });
  const sameNamespace = tailoring({ kind: 'Deployment', name: 'example-web' });

  test('getPrometheusMetrics queries the target namespace, cluster and kind', async () => {
    const target = tailoringMetricsTarget(crossNamespace);
    await apiClient.getPrometheusMetrics(target.namespace, target.name, 'app', 'cpu', '1h', target);
    expect(Object.fromEntries(lastQuery!)).toEqual({
      namespace: 'example-apps',
      podNamePrefix: 'example-app',
      containerName: 'app',
      resourceType: 'cpu',
      window: '1h',
      cluster: 'example-cluster',
      kind: 'StatefulSet',
    });
  });

  test('getPrometheusMetrics falls back to the Tailoring namespace', async () => {
    const target = tailoringMetricsTarget(sameNamespace);
    await apiClient.getPrometheusMetrics(target.namespace, target.name, 'web', 'memory', '1h', target);
    expect(Object.fromEntries(lastQuery!)).toEqual({
      namespace: 'example-system',
      podNamePrefix: 'example-web',
      containerName: 'web',
      resourceType: 'memory',
      window: '1h',
      kind: 'Deployment',
    });
  });

  test('getPrometheusMetrics sends the aggregation and asks for pod counts', async () => {
    const target = tailoringMetricsTarget(crossNamespace);
    await apiClient.getPrometheusMetrics(target.namespace, target.name, 'app', 'memory', '6h', target, 'avg');
    expect(Object.fromEntries(lastQuery!)).toEqual({
      namespace: 'example-apps',
      podNamePrefix: 'example-app',
      containerName: 'app',
      resourceType: 'memory',
      window: '6h',
      cluster: 'example-cluster',
      kind: 'StatefulSet',
      aggregation: 'avg',
      include: 'podCount',
    });
  });
});

// The responses below are the server's own (serverContract.fixtures.ts), so these prove the parsers against it.
describe('server contract: usage time series', () => {
  afterAll(() => {
    metricsResponse = () => Response.json({ success: true, data: [{ timestamp: 1, value: 2 }] });
  });

  test('the documented aggregated response, with a null step', async () => {
    metricsResponse = () => Response.json(USAGE_SERIES_RESPONSE);
    expect(await apiClient.getPrometheusMetrics('apps', 'example-api', 'app', 'cpu', '168h', undefined, 'avg')).toEqual({
      aggregation: 'avg',
      points: [{ timestamp: 1767606624, value: 0.039 }],
      podCount: [
        { timestamp: 1767606624, value: 20 },
        { timestamp: 1767609648, value: 0 },
      ],
      unit: 'cores',
      rateWindow: '5m0s',
      stepSeconds: 3024,
    });
  });

  test('memory without pod counts', async () => {
    metricsResponse = () => Response.json(USAGE_SERIES_MEMORY_RESPONSE);
    const series = await apiClient.getPrometheusMetrics('apps', 'example-api', 'app', 'memory', '1h', undefined, 'max');
    expect(series).toMatchObject({ aggregation: 'max', unit: 'MiB', podCount: [], points: [{ timestamp: 1767606624, value: 412.5 }] });
    expect(series.rateWindow).toBeUndefined();
  });

  test('no samples keeps the reason', async () => {
    metricsResponse = () => Response.json(USAGE_SERIES_NO_SAMPLES_RESPONSE);
    const series = await apiClient.getPrometheusMetrics('apps', 'example-api', 'app', 'cpu', '1h', undefined, 'avg');
    expect(series.points).toEqual([]);
    expect(series.reason).toContain('No cpu samples');
  });

  test('a rejected request says why', async () => {
    const error = 'the pods of CronJob example-report are not known: no Tailoring targets it';
    metricsResponse = () => Response.json({ success: false, error }, { status: 400 });
    await expect(apiClient.getPrometheusMetrics('apps', 'example-report', 'app', 'cpu', '1h', undefined, 'max')).rejects.toThrow(error);
  });

  test('the legacy array, which is also what an older server answers to any aggregation', async () => {
    metricsResponse = () => Response.json(LEGACY_USAGE_RESPONSE);
    const series = await apiClient.getPrometheusMetrics('apps', 'example-api', 'app', 'cpu', '1h', undefined, 'avg');
    expect(series).toEqual({
      points: [
        { timestamp: 1767606624, value: 0.051 },
        { timestamp: 1767609648, value: 0.047 },
      ],
      podCount: [],
    });
  });

  test('an empty or missing body is an empty series', async () => {
    metricsResponse = () => Response.json({ success: true, data: null });
    expect(await apiClient.getPrometheusMetrics('default', 'example-app', 'app', 'cpu')).toEqual({ points: [], podCount: [] });
  });
});

describe('normalizeUsageSeries', () => {
  test('drops malformed, null and negative points and keeps the last duplicate', () => {
    expect(
      normalizeUsageSeries([
        { timestamp: 3, value: 1 },
        { timestamp: 1, value: -1 },
        { timestamp: 'x', value: 1 },
        { timestamp: 2, value: null },
        { timestamp: 3, value: 5 },
        null,
      ]).points,
    ).toEqual([{ timestamp: 3, value: 5 }]);
  });

  test('gaps are the points without a value between two runs', () => {
    const points = [
      { timestamp: 1, value: 1 },
      { timestamp: 2, value: null, gap: true },
      { timestamp: 3, value: null },
      { timestamp: 4, value: 2, gap: true },
      { timestamp: null, value: null, gap: true },
    ];
    expect(normalizeUsageSeries({ aggregation: 'max', points })).toMatchObject({ points: [{ timestamp: 1 }, { timestamp: 4 }], gaps: [2] });
    const older = points.map(({ timestamp, value }) => ({ timestamp, value }));
    expect(normalizeUsageSeries({ aggregation: 'max', points: older })).not.toHaveProperty('gaps');
  });

  test('an unknown aggregation is treated as absent', () => {
    expect(normalizeUsageSeries({ aggregation: 'p95', points: [] }).aggregation).toBeUndefined();
  });

  test.each([[undefined], [null], ['text'], [42], [{}]])('survives %p', (raw) => {
    expect(normalizeUsageSeries(raw)).toEqual({ points: [], podCount: [] });
  });
});

describe('server contract: explanation', () => {
  afterAll(() => {
    tailoringResponse = () => Response.json({ success: true, data: {} });
  });

  test('the documented example: request and limit derivations per resource', async () => {
    tailoringResponse = () => Response.json(EXPLANATION_RESPONSE);
    const result = await apiClient.getTailoringExplanation('apps', 'example-api');
    expect(lastPath).toBe('/api/v1/tailorings/apps/example-api/explanation');
    expect(result.strategy).toBe('percentile');
    const [app] = result.containers;
    expect(app.name).toBe('app');
    expect(app.cpu.request.value).toBe('100m');
    expect(app.cpu.request.steps.map((s) => [s.key, s.basis])).toEqual([
      ['totalMedian', 'total'],
      ['divideByReplicas', 'averagePerPod'],
      ['divideByTargetUtilization', 'averagePerPod'],
      ['minCPU', 'rule'],
    ]);
    expect(app.cpu.request.steps[1]).toEqual({
      key: 'divideByReplicas',
      label: 'Divided by 20 typical replicas (the median replica count over the analysis window, within the bounds of HorizontalPodAutoscaler example-api)',
      basis: 'averagePerPod',
      inputs: [
        { name: 'total', value: 780, unit: 'millicores' },
        { name: 'typicalReplicas', value: 20, unit: 'replicas' },
      ],
      output: { value: 39, unit: 'millicores' },
    });
    expect(app.cpu.limit.value).toBe('123m');
    expect(app.cpu.limit.steps.map((s) => s.key)).toEqual(['p99', 'limitsBuffer']);
    expect(app.cpu.reason).toContain('60% cpu Utilization target');
    expect(app.memory.request.steps[1].output).toEqual({ value: 503316480, unit: 'bytes' });
    expect(app.memory.limit.value).toBe('559Mi');
  });

  test('warnings, guards and the policy of the recommendation', async () => {
    tailoringResponse = () => Response.json(EXPLANATION_RESPONSE);
    const { containers, policy } = await apiClient.getTailoringExplanation('apps', 'example-api');
    expect(containers[0].warnings).toEqual([expect.stringContaining('CPU throttling was not detected due to lack of signal')]);
    expect(containers[0].guards.map((g) => [g.guard, g.resource, g.clamped])).toEqual([
      ['Autoscaler', 'cpu', false],
      ['PeakPodMemory', 'memory', false],
      ['ObservedPeak', 'memory', true],
      ['RuntimeMemoryCap', 'memory', false],
    ]);
    expect(policy).toEqual({ source: 'default', runtimeMemoryCap: 'enabled' });
  });

  test('an older server sends no warnings, guards or policy, and malformed ones are dropped', () => {
    const older = normalizeExplanation({ containers: [{ name: 'app' }] });
    expect(older.containers[0]).toMatchObject({ warnings: [], guards: [] });
    expect(older.policy).toBeUndefined();
    const odd = normalizeExplanation({ containers: [{ name: 'app', warnings: ['', 3, null], guards: ['x', { guard: 'LimitRange' }] }], policy: 'none' });
    expect(odd.containers[0]).toMatchObject({ warnings: [], guards: [] });
  });

  test('the documented autoscaling fit', async () => {
    tailoringResponse = () => Response.json(EXPLANATION_RESPONSE);
    const { autoscalingFit } = await apiClient.getTailoringExplanation('apps', 'example-api');
    expect(autoscalingFit?.rule).toBe('hpaCPUWithSteadyMemory');
    expect(autoscalingFit?.cpu).toMatchObject({
      currentController: { kind: 'hpa', name: 'example-api', metric: 'cpu Utilization', targetUtilization: 60, controlledResources: [] },
      change: false,
      evidence: { peakToBaseline: 2.11, container: 'app', spikeThreshold: 2, steady: false },
    });
    expect(autoscalingFit?.memory).toMatchObject({
      currentController: { kind: 'none' },
      suggestedController: { kind: 'vpa', controlledResources: ['memory'] },
      change: true,
      evidence: { peakToBaseline: 1.13, steady: true },
    });
  });

  test('status.lastAnalysis.explanation of the Tailoring is the same shape', () => {
    const embedded = embeddedExplanation({ status: { lastAnalysis: { explanation: EMBEDDED_EXPLANATION } } });
    expect(embedded).toEqual(normalizeExplanation(EXPLANATION_RESPONSE.data));
    expect(embedded?.containers[0].cpu.request.steps).toHaveLength(4);
  });

  test.each([
    ['not analysed', EXPLANATION_NOT_ANALYZED_RESPONSE, 'not been analyzed'],
    ['analysed before the explanation was recorded', EXPLANATION_NOT_RECORDED_RESPONSE, 'did not record an explanation'],
  ])('%s: no containers and a reason', async (_, response, reason) => {
    tailoringResponse = () => Response.json(response);
    const result = await apiClient.getTailoringExplanation('apps', 'example-api');
    expect(result.containers).toEqual([]);
    expect(result.reason).toContain(reason);
    expect(result.autoscalingFit).toBeUndefined();
  });

  test('Go zero values: a limit with only a reason and controllers without a kind', async () => {
    tailoringResponse = () => Response.json(EXPLANATION_SPARSE_RESPONSE);
    const result = await apiClient.getTailoringExplanation('apps', 'example-api');
    const [app] = result.containers;
    expect(app.cpu.limit).toEqual({ steps: [], reason: 'No cpu usage was measured.' });
    expect(app.memory.request).toEqual({ steps: [] });
    expect(result.autoscalingFit).toMatchObject({ rule: 'noChange', cpu: { currentController: { kind: 'none' }, change: false } });
    expect(result.autoscalingFit?.cpu?.reason).toBeUndefined();
  });

  test('an older server rejects the path with 400 Invalid path: EndpointUnavailableError', async () => {
    tailoringResponse = () => Response.json(EXPLANATION_OLDER_SERVER_ERROR, { status: 400 });
    expect(await apiClient.getTailoringExplanation('apps', 'example-api').catch((e) => e)).toBeInstanceOf(EndpointUnavailableError);
  });

  test('a plain 404 is EndpointUnavailableError', async () => {
    tailoringResponse = () => new Response('404 page not found\n', { status: 404 });
    expect(await apiClient.getTailoringExplanation('apps', 'example-api').catch((e) => e)).toBeInstanceOf(EndpointUnavailableError);
  });

  test('an unknown Tailoring keeps the server message', async () => {
    tailoringResponse = () => Response.json({ success: false, error: 'tailoring "missing" not found' }, { status: 404 });
    const err = await apiClient.getTailoringExplanation('apps', 'missing').catch((e) => e);
    expect(err).not.toBeInstanceOf(EndpointUnavailableError);
    expect(err.message).toContain('not found');
  });

  test('encodes the names in the path', async () => {
    tailoringResponse = () => Response.json(EXPLANATION_NOT_ANALYZED_RESPONSE);
    await apiClient.getTailoringExplanation('example ns', 'example-api');
    expect(lastPath).toBe('/api/v1/tailorings/example%20ns/example-api/explanation');
  });
});

describe('normalizeExplanation', () => {
  test('"same" as the suggested controller is the current one, unchanged', () => {
    const fit = normalizeExplanation({
      containers: [],
      autoscalingFit: { rule: 'noChange', cpu: { currentController: { kind: 'HPA', name: 'example-api' }, suggestedController: 'same', change: true, evidence: {} } },
    }).autoscalingFit?.cpu;
    expect(fit?.suggestedController).toEqual(fit!.currentController);
    expect(fit?.currentController.kind).toBe('hpa');
    expect(fit?.change).toBe(false);
  });

  test('without a change flag, change is derived from the controllers', () => {
    const fit = normalizeExplanation({
      containers: [],
      autoscalingFit: { memory: { currentController: { kind: 'none' }, suggestedController: { kind: 'vpa' } } },
    }).autoscalingFit?.memory;
    expect(fit?.change).toBe(true);
  });

  test('an empty step value is kept as not set, an unknown basis as undefined', () => {
    const [step] = normalizeExplanation({
      containers: [{ name: 'app', cpu: { request: { steps: [{ key: 'p95', basis: 'p95', output: { value: '', unit: 'millicores' } }] } } }],
    }).containers[0].cpu.request.steps;
    expect(step).toEqual({ key: 'p95', label: 'p95', inputs: [], output: { unit: 'millicores' } });
  });

  test.each([[undefined], [null], [[]], ['text'], [{ containers: 'nope', autoscalingFit: [] }]])('survives %p', (raw) => {
    expect(normalizeExplanation(raw)).toEqual({ containers: [] });
  });

  test('embeddedExplanation reads only status.lastAnalysis.explanation', () => {
    expect(embeddedExplanation({ status: { lastAnalysis: { explanation: { containers: [{ name: 'a' }] } } } })?.containers[0].name).toBe('a');
    expect(embeddedExplanation({ status: { lastAnalysis: {} } })).toBeUndefined();
    expect(embeddedExplanation({ status: { explanation: { containers: [] } } })).toBeUndefined();
    expect(embeddedExplanation({ status: { lastAnalysis: { explanation: 'text' } } })).toBeUndefined();
  });
});

describe('forecastParams', () => {
  test('sends the metrics parameters plus the default horizon and confidence', () => {
    expect(
      forecastParams('default', 'example-app', 'app', 'cpu', '1h', { cluster: 'example-cluster', kind: 'StatefulSet' }),
    ).toEqual({
      ...prometheusMetricsParams('default', 'example-app', 'app', 'cpu', '1h', {
        cluster: 'example-cluster',
        kind: 'StatefulSet',
      }),
      horizon: '24h',
      confidence: '0.95',
    });
  });

  test('passes a custom horizon and confidence', () => {
    const result = forecastParams('default', 'example-app', 'app', 'memory', '6h', undefined, {
      horizon: '48h',
      confidence: 0.8,
    });
    expect(result.horizon).toBe('48h');
    expect(result.confidence).toBe('0.8');
  });
});

describe('apiClient.getPrometheusForecast', () => {
  const forecast = {
    history: [{ timestamp: 100, value: 0.4 }],
    forecast: [{ timestamp: 160, value: 0.5, lower: 0.3, upper: 0.7 }],
    level: 0.95,
    model: 'ARIMA(1,1,1)',
    sampleInterval: 60,
  };
  const target = tailoringMetricsTarget(
    tailoring({ kind: 'StatefulSet', name: 'example-app', namespace: 'example-apps', cluster: 'example-cluster' }),
  );
  const fetchForecast = () =>
    apiClient.getPrometheusForecast(target.namespace, target.name, 'app', 'cpu', '1h', target);

  test('sends the same parameters as getPrometheusMetrics plus horizon and confidence', async () => {
    forecastResponse = () => Response.json({ success: true, data: forecast });
    await apiClient.getPrometheusMetrics(target.namespace, target.name, 'app', 'cpu', '1h', target);
    const metricsQuery = Object.fromEntries(lastQuery!);

    expect(await fetchForecast()).toEqual(forecast);
    expect(lastPath).toBe('/api/v1/prometheus/forecast');
    expect(Object.fromEntries(lastQuery!)).toEqual({ ...metricsQuery, horizon: '24h', confidence: '0.95' });
  });

  test('returns an empty forecast with its fallback reason instead of failing', async () => {
    const empty = { ...forecast, forecast: [], fallbackReason: 'not enough samples' };
    forecastResponse = () => Response.json({ success: true, data: empty });
    expect(await fetchForecast()).toEqual(empty);
  });

  test('reports a server without the endpoint as unavailable', async () => {
    forecastResponse = () => new Response('404 page not found\n', { status: 404 });
    const err = await fetchForecast().catch((e) => e);
    expect(err).toBeInstanceOf(ForecastUnavailableError);
    expect(err.message).toContain('not available');
  });

  test('shows the server message for a 404 with a JSON error', async () => {
    forecastResponse = () => Response.json({ success: false, error: 'workload not found' }, { status: 404 });
    const err = await fetchForecast().catch((e) => e);
    expect(err).not.toBeInstanceOf(ForecastUnavailableError);
    expect(err.message).toBe('workload not found');
  });

  test('shows the server message for a 500', async () => {
    forecastResponse = () => Response.json({ success: false, error: 'Prometheus query failed' }, { status: 500 });
    await expect(fetchForecast()).rejects.toThrow('Prometheus query failed');
  });

  test('shows the status for a 500 without a message', async () => {
    forecastResponse = () => new Response('', { status: 500 });
    await expect(fetchForecast()).rejects.toThrow('Forecast request failed with status 500');
  });

  test.each([
    ['success false', { success: false, error: 'model did not converge' }, 'model did not converge'],
    ['no data', { success: true }, 'The server returned no forecast'],
    ['null data', { success: true, data: null }, 'The server returned no forecast'],
    ['a non-string error', { success: false, error: 42 }, 'The server returned no forecast'],
  ])('throws instead of returning an empty series for %s', async (_, body, message) => {
    forecastResponse = () => Response.json(body);
    await expect(fetchForecast()).rejects.toThrow(message);
  });

  test('throws for a non-JSON 200 body', async () => {
    forecastResponse = () => new Response('<html></html>', { headers: { 'Content-Type': 'text/html' } });
    await expect(fetchForecast()).rejects.toThrow('The server returned no forecast');
  });

  test('does not change getPrometheusMetrics responses', async () => {
    expect((await apiClient.getPrometheusMetrics('default', 'example-app', 'app', 'cpu')).points).toEqual([{ timestamp: 1, value: 2 }]);
  });
});

describe('forecastError', () => {
  test('keeps the message of a network error', () => {
    expect(forecastError(new AxiosError('Network Error', 'ERR_NETWORK')).message).toBe('Network Error');
  });

  test('passes other errors through', () => {
    const err = new Error('boom');
    expect(forecastError(err)).toBe(err);
    expect(forecastError('boom').message).toBe('boom');
  });
});

// Shapes as returned by the server's /api/v1/analytics endpoints.
const amounts = (reclaimableCores: number, increaseCores: number, reclaimableGiB: number, increaseGiB: number) => ({
  cpu: { reclaimableCores, increaseCores, netCores: reclaimableCores - increaseCores },
  memory: { reclaimableGiB, increaseGiB, netGiB: reclaimableGiB - increaseGiB },
});

const counts = {
  total: 8,
  included: 4,
  skippedNoAnalysis: 1,
  skippedTargetNotFound: 1,
  skippedNoReplicas: 1,
  skippedNoCurrentRequest: 1,
};

const savingsReport = {
  totals: amounts(1.5, 0.25, 2, 0.5),
  byCluster: [
    { cluster: '', tailorings: 1, ...amounts(0, 0.25, 0, 0.5) },
    { cluster: 'example-cluster', tailorings: 3, ...amounts(1.5, 0, 2, 0) },
  ],
  byNamespace: [
    { cluster: '', namespace: 'example-namespace', tailorings: 1, ...amounts(0, 0.25, 0, 0.5) },
    { cluster: 'example-cluster', namespace: 'example-namespace', tailorings: 2, ...amounts(1.45, 0, 1.8828125, 0) },
    { cluster: 'example-cluster', namespace: 'example-small', tailorings: 1, ...amounts(0.05, 0, 0.1171875, 0) },
  ],
  tailorings: counts,
};

describe('apiClient.getSavingsSummary', () => {
  test('requests the savings endpoint and keeps the server shape', async () => {
    analyticsResponse = () => Response.json({ success: true, data: savingsReport });
    const report = await apiClient.getSavingsSummary();
    expect(lastPath).toBe('/api/v1/analytics/savings');
    expect([...(lastQuery?.keys() ?? [])]).toEqual([]);
    expect(report).toEqual(savingsReport);
  });

  test('sends the price parameters the server reads, only when valid', async () => {
    analyticsResponse = () => Response.json({ success: true, data: savingsReport });
    await apiClient.getSavingsSummary({ cpuPricePerCoreHour: 0.03, memPricePerGiBHour: 0.004 });
    expect(lastQuery?.get('cpuPricePerCoreHour')).toBe('0.03');
    expect(lastQuery?.get('memPricePerGiBHour')).toBe('0.004');
    await apiClient.getSavingsSummary({ cpuPricePerCoreHour: -1, memPricePerGiBHour: NaN });
    expect([...(lastQuery?.keys() ?? [])]).toEqual([]);
  });

  test('keeps cost and pricing when the server priced the request', async () => {
    const cost = { reclaimablePerHour: 0.05, increasePerHour: 0.01, netPerHour: 0.04, reclaimablePerMonth: 36.5, increasePerMonth: 7.3, netPerMonth: 29.2 };
    const pricing = { cpuPricePerCoreHour: 0.03, source: 'opencost', asOf: '2026-12-28', note: 'memory has no price' };
    analyticsResponse = () =>
      Response.json({
        success: true,
        data: { ...savingsReport, totals: { ...savingsReport.totals, cost }, pricing: { ...pricing, memPricePerGiBHour: null, currency: '' } },
      });
    const report = await apiClient.getSavingsSummary({ cpuPricePerCoreHour: 0.03 });
    expect(report.totals.cost).toEqual(cost);
    expect(report.pricing).toEqual(pricing);
    expect(Object.keys(report.pricing ?? {})).not.toContain('currency');
  });

  test('works out the monthly cost for a server that only sends the hourly one', () => {
    const { totals } = normalizeSavings({ totals: { cost: { reclaimablePerHour: 2, increasePerHour: 1, netPerHour: 1 } } });
    expect(totals.cost).toMatchObject({ reclaimablePerMonth: 1460, increasePerMonth: 730, netPerMonth: 730 });
  });

  test('a plain 404 from a server without the endpoint is EndpointUnavailableError', async () => {
    analyticsResponse = () => new Response('404 page not found\n', { status: 404 });
    const err = await apiClient.getSavingsSummary().catch((e) => e);
    expect(err).toBeInstanceOf(EndpointUnavailableError);
  });

  test('a 404 with a JSON error is a regular error', async () => {
    analyticsResponse = () => Response.json({ success: false, error: 'no Atelier found' }, { status: 404 });
    const err = await apiClient.getSavingsSummary().catch((e) => e);
    expect(err).not.toBeInstanceOf(EndpointUnavailableError);
    expect(err.message).toBe('no Atelier found');
  });

  test.each([
    ['a JSON error', () => Response.json({ success: false, error: 'listing Tailorings failed' }, { status: 500 }), 'listing Tailorings failed'],
    ['an invalid price', () => Response.json({ success: false, error: 'invalid cpuPricePerCoreHour "x"' }, { status: 400 }), 'invalid cpuPricePerCoreHour "x"'],
    ['an empty body', () => new Response('', { status: 500 }), 'Savings request failed with status 500'],
    ['success: false with status 200', () => Response.json({ success: false, error: 'boom' }), 'boom'],
  ])('rejects with the server message for %s', async (_, response, message) => {
    analyticsResponse = response;
    const err = await apiClient.getSavingsSummary().catch((e) => e);
    expect(err).not.toBeInstanceOf(EndpointUnavailableError);
    expect(err.message).toBe(message);
  });

  test.each([
    ['no data', { success: true }],
    ['null data', { success: true, data: null }],
    ['an empty report', { success: true, data: { totals: amounts(0, 0, 0, 0), byCluster: [], byNamespace: [], tailorings: { total: 0 } } }],
    ['lists that are not lists', { success: true, data: { byCluster: 'nope', byNamespace: {} } }],
  ])('returns an empty report for %s', async (_, body) => {
    analyticsResponse = () => Response.json(body);
    const report = await apiClient.getSavingsSummary();
    expect(report.byCluster).toEqual([]);
    expect(report.byNamespace).toEqual([]);
    expect(report.totals).toEqual(amounts(0, 0, 0, 0));
    expect(report.tailorings).toEqual({ total: 0, included: 0, skippedNoAnalysis: 0, skippedTargetNotFound: 0, skippedNoReplicas: 0, skippedNoCurrentRequest: 0 });
  });
});

describe('normalizeSavings', () => {
  test('coerces malformed numbers and keeps negatives', () => {
    const report = normalizeSavings({
      totals: { cpu: { reclaimableCores: '0.5', increaseCores: 'x', netCores: -0.25 }, memory: { netGiB: Infinity } },
      byCluster: [{ cluster: 42, tailorings: -3 }, null],
      tailorings: { total: '2', included: 1.6 },
    });
    expect(report.totals).toEqual({
      cpu: { reclaimableCores: 0.5, increaseCores: 0, netCores: -0.25 },
      memory: { reclaimableGiB: 0, increaseGiB: 0, netGiB: 0 },
    });
    expect(report.byCluster.map((g) => [g.cluster, g.tailorings])).toEqual([['', 0], ['', 0]]);
    expect(report.byCluster[0].namespace).toBeUndefined();
    expect(report.tailorings.total).toBe(2);
    expect(report.tailorings.included).toBe(2);
  });

  test('marks byNamespace entries without a namespace with an empty one', () => {
    const report = normalizeSavings({ byNamespace: [{ cluster: 'example-cluster', namespace: '', tailorings: 1 }] });
    expect(report.byNamespace[0].namespace).toBe('');
  });

  test('keeps requested totals and net percentages, negative ones included', () => {
    const report = normalizeSavings({
      totals: {
        cpu: { reclaimableCores: 12.5, increaseCores: 1.25, netCores: 11.25, totalRequestedCores: 90, netPercent: 12.5 },
        memory: { reclaimableGiB: 0, increaseGiB: 3, netGiB: -3, totalRequestedGiB: 60, netPercent: -5 },
      },
      byNamespace: [
        { cluster: 'example-cluster', namespace: 'example-namespace', tailorings: 1, cpu: { totalRequestedCores: 0, netPercent: null } },
      ],
    });
    expect(report.totals.cpu).toEqual({ reclaimableCores: 12.5, increaseCores: 1.25, netCores: 11.25, totalRequestedCores: 90, netPercent: 12.5 });
    expect(report.totals.memory.netPercent).toBe(-5);
    expect(report.byNamespace[0].cpu.totalRequestedCores).toBe(0);
    expect(report.byNamespace[0].cpu.netPercent).toBeUndefined();
  });

  test.each([
    ['missing (older server)', {}],
    ['null', { totalRequestedCores: null, netPercent: null }],
    ['garbage', { totalRequestedCores: 'lots', netPercent: { value: 3 } }],
    ['infinite', { totalRequestedCores: Infinity, netPercent: -Infinity }],
    ['a negative total', { totalRequestedCores: -4 }],
  ])('leaves requested totals and percentages unset when %s', (_, cpu) => {
    const report = normalizeSavings({ totals: { cpu, memory: cpu } });
    expect(report.totals.cpu.totalRequestedCores).toBeUndefined();
    expect(report.totals.cpu.netPercent).toBeUndefined();
    expect(report.totals.memory.totalRequestedGiB).toBeUndefined();
    expect('totalRequestedCores' in report.totals.cpu).toBe(false);
  });
});

describe('apiClient.getTailoring', () => {
  test('returns the Tailoring with its status passed through', async () => {
    const scaling = { autoscalers: ['HorizontalPodAutoscaler/example-app'], reason: 'r' };
    tailoringResponse = () =>
      Response.json({
        success: true,
        data: {
          metadata: { name: 'example-app', namespace: 'example-namespace' },
          spec: { target: { kind: 'Deployment', name: 'example-app' }, fitProfileRef: { name: 'balanced' } },
          status: { scaling, autoscalers: [{ kind: 'HorizontalPodAutoscaler', name: 'example-app', minReplicas: 2 }] },
        },
      });
    const t = await apiClient.getTailoring('example-namespace', 'example-app');
    expect(lastPath).toBe('/api/v1/tailorings/example-namespace/example-app');
    expect(t.status.scaling).toEqual(scaling);
    expect(t.status.autoscalers?.[0].minReplicas).toBe(2);
    expect(t.spec.target).toEqual({ kind: 'Deployment', name: 'example-app', namespace: undefined, cluster: undefined });
  });

  test('gives a malformed Tailoring the structure the detail page reads', async () => {
    tailoringResponse = () =>
      Response.json({
        success: true,
        data: {
          metadata: { name: ['x'] },
          spec: { target: 'nope', fitProfileRef: null },
          status: {
            conditions: 'x',
            prState: { open: true },
            prNumber: 'NaN',
            lastAnalysis: {
              containers: [null, 'x', { name: 'app', current: { requests: { cpu: 0.5, memory: { a: 1 } } }, recommended: 'x', p95CPU: [] }],
            },
          },
        },
      });
    const t = await apiClient.getTailoring('example-namespace', 'example-app');
    expect(t.metadata.name).toBe('');
    expect(t.spec.target.kind).toBe('');
    expect(t.spec.fitProfileRef.name).toBe('');
    expect(t.status.conditions).toEqual([]);
    expect(t.status.prState).toBeUndefined();
    expect(t.status.prNumber).toBeUndefined();
    expect(t.status.lastAnalysis?.containers).toHaveLength(1);
    const c = t.status.lastAnalysis!.containers![0];
    expect(c.current?.requests).toEqual({ cpu: '0.5', memory: undefined });
    expect(c.recommended).toEqual({ requests: undefined, limits: undefined });
    expect(c.p95CPU).toBeUndefined();
  });

  test('drops a lastAnalysis that is not an object and fills in a missing status', async () => {
    tailoringResponse = () => Response.json({ success: true, data: { metadata: {}, spec: {}, status: { lastAnalysis: 'yesterday' } } });
    expect((await apiClient.getTailoring('example-namespace', 'example-app')).status.lastAnalysis).toBeUndefined();
    tailoringResponse = () => Response.json({ success: true, data: { metadata: {} } });
    expect((await apiClient.getTailoring('example-namespace', 'example-app')).status.conditions).toEqual([]);
  });

  test.each([
    ['no data', { success: true }],
    ['a list', { success: true, data: [] }],
    ['a string', { success: true, data: 'x' }],
  ])('rejects %s', async (_, body) => {
    tailoringResponse = () => Response.json(body);
    await expect(apiClient.getTailoring('example-namespace', 'example-app')).rejects.toThrow('Tailoring not found');
  });
});

describe('apiClient.getTopGains', () => {
  const gain = (container: string, cpuSavingCores?: number, memorySavingGiB?: number) => ({
    cluster: 'example-cluster',
    namespace: 'example-namespace',
    tailoring: 'example-app',
    workloadKind: 'Deployment',
    workloadName: 'example-app',
    workloadNamespace: 'example-namespace',
    container,
    replicas: 3,
    currentRequests: { cpu: '500m', memory: '512Mi' },
    recommendedRequests: { cpu: '200m', memory: '256Mi' },
    ...(cpuSavingCores === undefined ? {} : { cpuSavingCores }),
    ...(memorySavingGiB === undefined ? {} : { memorySavingGiB }),
  });
  const topGains = { limit: 5, byCPU: [gain('app', 0.9, 0.75)], byMemory: [gain('app', 0.9, 0.75), gain('cache', undefined, 2)], tailorings: counts };

  test('sends the limit and keeps the server shape', async () => {
    analyticsResponse = () => Response.json({ success: true, data: topGains });
    const report = await apiClient.getTopGains(5);
    expect(lastPath).toBe('/api/v1/analytics/top-gains');
    expect(lastQuery?.get('limit')).toBe('5');
    expect(report.limit).toBe(5);
    expect(report.tailorings).toEqual(counts);
    expect(report.byCPU).toEqual([gain('app', 0.9, 0.75)]);
    expect(report.byMemory[1].cpuSavingCores).toBeUndefined();
    expect(report.byMemory[1].memorySavingGiB).toBe(2);
  });

  test.each([
    [0, '1'],
    [2.7, '2'],
    [1000, '200'],
    [NaN, '10'],
  ])('keeps limit %p within what the server accepts (%s)', async (limit, sent) => {
    analyticsResponse = () => Response.json({ success: true, data: topGains });
    await apiClient.getTopGains(limit);
    expect(lastQuery?.get('limit')).toBe(sent);
  });

  test.each([
    ['null', null],
    ['an object without lists', { foo: 1 }],
    ['lists that are not lists', { byCPU: 'x', byMemory: null }],
  ])('returns no gains for %s', (_, raw) => {
    const report = normalizeTopGains(raw);
    expect(report.byCPU).toEqual([]);
    expect(report.byMemory).toEqual([]);
  });

  test('drops non-numeric savings and empty request values', () => {
    const [g] = normalizeTopGains({ byCPU: [{ ...gain('app'), cpuSavingCores: 'lots', currentRequests: { cpu: '' } }] }).byCPU;
    expect(g.cpuSavingCores).toBeUndefined();
    expect(g.currentRequests).toEqual({ cpu: undefined, memory: undefined });
  });

  test('a plain 404 is EndpointUnavailableError', async () => {
    analyticsResponse = () => new Response('404 page not found\n', { status: 404 });
    expect(await apiClient.getTopGains().catch((e) => e)).toBeInstanceOf(EndpointUnavailableError);
  });
});

describe('tailoringAnalysisState', () => {
  const summary = {
    name: 'example-app',
    namespace: 'example-namespace',
    targetKind: 'Deployment',
    targetName: 'example-app',
    paused: false,
    targetFound: false,
    vpaDetected: false,
    containerCount: 0,
    readyCondition: 'False',
  };

  test('reads the Analyzed condition fields', () => {
    expect(
      tailoringAnalysisState({
        ...summary,
        analyzedCondition: 'False',
        analyzedReason: 'TargetNotFound',
        analyzedMessage: 'Deployment example-namespace/example-app not found',
        nextAnalysisTime: '2026-01-01T00:05:00Z',
        consecutiveFailures: 3,
      }),
    ).toEqual({
      status: 'False',
      reason: 'TargetNotFound',
      message: 'Deployment example-namespace/example-app not found',
      nextAnalysisTime: new Date('2026-01-01T00:05:00Z'),
      consecutiveFailures: 3,
    });
  });

  test('handles a summary from an older server', () => {
    expect(tailoringAnalysisState(summary)).toEqual({
      status: undefined,
      reason: undefined,
      message: undefined,
      nextAnalysisTime: undefined,
      consecutiveFailures: 0,
    });
  });

  test('ignores unparseable times, bogus counts and blank strings', () => {
    const state = tailoringAnalysisState({ ...summary, analyzedCondition: ' ', nextAnalysisTime: 'soon', consecutiveFailures: -2, analyzedReason: '  ' });
    expect(state.status).toBeUndefined();
    expect(state.nextAnalysisTime).toBeUndefined();
    expect(state.consecutiveFailures).toBe(0);
    expect(state.reason).toBeUndefined();
  });
});

describe('apiClient.getFleet', () => {
  const query: FleetQuery = { window: '336h', scope: 'all', clusters: ['example-east', 'example-west'], namespaces: ['apps'] };

  test('sends the filters the server reads', async () => {
    analyticsResponse = () => Response.json(FLEET_RESPONSE);
    await apiClient.getFleet(query);
    expect(lastPath).toBe('/api/v1/analytics/fleet');
    expect(lastQuery?.toString()).toBe('window=336h&scope=all&cluster=example-east&cluster=example-west&namespace=apps');
  });

  test('keeps the documented response, with null for steps without data', async () => {
    analyticsResponse = () => Response.json(FLEET_RESPONSE);
    const report = await apiClient.getFleet(query);
    expect(report).toEqual({
      scope: 'managed',
      workloads: 142,
      excluded: { notAnalyzed: 2, invalidTarget: 0, targetNotFound: 0 },
      stepSeconds: 3600,
      supported: true,
      partial: false,
      dataFrom: Date.parse('2026-12-21T14:00:00Z') / 1000,
      timestamps: FLEET_RESPONSE.data.timestamps,
      cpu: FLEET_RESPONSE.data.cpu,
      memory: FLEET_RESPONSE.data.memory,
      recommendedFrom: Date.parse('2026-12-22T00:00:00Z') / 1000,
      eventsFrom: Date.parse('2026-12-20T09:12:00Z') / 1000,
      events: [
        {
          time: Date.parse('2026-12-28T12:40:00Z') / 1000,
          provider: 'github',
          number: 12,
          url: 'https://github.com/example/apps/pull/12',
          cluster: '',
          namespace: 'apps',
          tailoring: 'example-api',
          cpuCores: -22.25,
          memoryGiB: -82,
        },
      ],
      savings: FLEET_RESPONSE.data.savings,
      errors: FLEET_RESPONSE.data.errors,
    });
  });

  test('an unsupported metrics source has no series', async () => {
    analyticsResponse = () => Response.json(FLEET_UNSUPPORTED_RESPONSE);
    const report = await apiClient.getFleet(query);
    expect(report).toMatchObject({ supported: false, timestamps: [], errors: [] });
    expect(report.cpu).toBeUndefined();
  });

  test('short, malformed and negative values become null', () => {
    const report = normalizeFleet({ supported: true, timestamps: [1, 2, 3], step: 'x', cpu: { requested: [1, 'x'], usage: 'no', limits: [-1, 2, null] } });
    expect(report.cpu).toEqual({ requested: [1, null, null], usage: [null, null, null], limits: [null, 2, null] });
    expect(report.memory).toBeUndefined();
  });

  test('what is not recorded stays absent, and unusable events are dropped', () => {
    const base = { supported: true, timestamps: [1, 2], cpu: { requested: [1, 1] } };
    const older = normalizeFleet(base);
    expect(older.events).toBeUndefined();
    expect(older.savings).toBeUndefined();
    expect(older.cpu?.recommended).toBeUndefined();
    const { events, savings } = normalizeFleet({
      ...base,
      events: [
        { time: '2026-12-28T12:00:00Z', type: 'merged', number: 2, url: 'javascript:alert(1)', namespace: 'apps', tailoring: 'b', verification: 'Verified' },
        { time: '2026-12-27T12:00:00Z', type: 'merged', namespace: 'apps', tailoring: 'a', cpuCores: null },
        { time: 'yesterday', type: 'merged' },
        { time: '2026-12-27T12:00:00Z', type: 'closed' },
      ],
      savings: { cpuCores: [null, -3] },
    });
    expect(events?.map((e) => e.tailoring)).toEqual(['a', 'b']);
    expect(events?.[0]).not.toHaveProperty('cpuCores');
    expect(events?.[1]).not.toHaveProperty('url');
    expect(events?.[1].verification).toBe('Verified');
    expect(savings).toEqual({ cpuCores: [null, -3], memoryGiB: [null, null], basis: 'merged' });
  });

  test('tells a server without the endpoint from one without an Atelier', async () => {
    analyticsResponse = () => new Response('404 page not found\n', { status: 404 });
    expect(await apiClient.getFleet(query).catch((e) => e)).toBeInstanceOf(EndpointUnavailableError);
    analyticsResponse = () => Response.json({ success: false, error: 'no Atelier found' }, { status: 404 });
    const err = await apiClient.getFleet(query).catch((e) => e);
    expect(err).not.toBeInstanceOf(EndpointUnavailableError);
    expect(err.message).toBe('no Atelier found');
  });
});

describe('apiClient.getDiscoveryReport', () => {
  const failure = async (response: () => Response) => {
    discoveryResponse = response;
    return apiClient.getDiscoveryReport().then(
      () => undefined,
      (err: unknown) => err,
    );
  };

  test('reads the report', async () => {
    discoveryResponse = () => Response.json(DISCOVERY_REPORT_RESPONSE);
    const report = await apiClient.getDiscoveryReport();
    const { totals, pricing, skipped, workloads } = DISCOVERY_REPORT_RESPONSE.data;
    expect(lastPath).toBe('/api/v1/discovery/report');
    expect(report).toMatchObject({ schemaVersion: 1, window: '168h', comparisonWindow: '720h', partial: false, warnings: [], totals, pricing, skipped });
    expect(report.workloads.map((w) => [w.name, w.provisioning, w.protected, w.cpuCores])).toEqual(workloads.map((w) => [w.name, w.provisioning, w.protected, w.cpuCores]));
  });

  test('tells a server where discovery is off from an older one', async () => {
    const off = await failure(() => Response.json({ success: false, error: 'Discovery is off; start the server with --auto-discover' }, { status: 404 }));
    expect(off).toBeInstanceOf(DiscoveryOffError);
    expect(await failure(() => new Response('404 page not found', { status: 404 }))).toBeInstanceOf(EndpointUnavailableError);
  });

  test('tells a first scan that is running from one that failed', async () => {
    const running = await failure(() => Response.json({ success: false, error: 'the first scan has not finished yet' }, { status: 503 }));
    expect(running).toBeInstanceOf(NoDiscoveryReportError);
    expect(running).toMatchObject({ scanning: true });
    const failed = await failure(() => Response.json({ success: false, error: 'the scan failed: connection refused' }, { status: 503 }));
    expect(failed).toBeInstanceOf(NoDiscoveryReportError);
    expect(failed).toMatchObject({ scanning: false, message: 'the scan failed: connection refused' });
  });

  test('a proxy error is neither', async () => {
    const err = await failure(() => new Response('<html>503</html>', { status: 503 }));
    expect(err).not.toBeInstanceOf(NoDiscoveryReportError);
    expect((err as Error).message).toBe('Discovery report request failed with status 503');
  });
});

describe('normalizeDiscoveryReport', () => {
  test('a malformed answer becomes an empty report', () => {
    for (const raw of [undefined, null, 'x', { totals: 1, workloads: {}, skipped: 'x', warnings: [1, '', null] }]) {
      expect(normalizeDiscoveryReport(raw)).toMatchObject({ partial: false, warnings: [], workloads: [], skipped: [], totals: { workloads: 0, cost: undefined, lowConfidence: { workloads: 0 } } });
    }
  });

  test('a workload without a sizing state is unknown', () => {
    expect(normalizeDiscoveryReport({ workloads: [{ name: 'x' }, null] }).workloads.map((w) => w.provisioning)).toEqual(['unknown', 'unknown']);
  });
});
