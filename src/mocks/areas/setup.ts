import { ACTOR } from '../fleet.ts';
import { problem, type MockContext, type MockRoute, type Schemas } from '../types.ts';

function policies({ scenario, fleet, ago }: MockContext): Schemas['Policy'][] {
  if (scenario.empty) return [];
  const policy = (name: string, priority: number, mode: Schemas['PolicyMode'], description: string, clusters?: string[], guardrails: Schemas['Guardrails'] = {}): Schemas['Policy'] => ({
    name,
    priority,
    mode,
    description,
    enabled: true,
    scope: clusters ? { include: [{ clusters }] } : {},
    settings: { analysisWindow: '168h', strategy: 'percentile' },
    guardrails,
    revision: 3,
    matching: fleet.workloads.filter((w) => !clusters || clusters.includes(w.cluster)).length,
    createdAt: ago(900),
    updatedAt: ago(50),
    createdBy: ACTOR,
    updatedBy: ACTOR,
  });
  return [
    policy('production-guardrails', 200, 'write', 'Never below 100m and 128Mi in production', ['prod-east', 'prod-west'], { minCPU: '100m', minMemory: '128Mi', maxChangePercent: 40 }),
    policy('recommend-only-staging', 150, 'recommend', 'No pull requests for staging', ['staging']),
    policy('defaults', 10, 'write', 'What applies to all workloads'),
  ];
}

const withDatabase = (answer: (context: MockContext) => object) => (context: MockContext) =>
  context.scenario.database === 'none' ? problem(501, 'database_required', 'Policies need a server with a database') : answer(context);

const PROFILES = [
  { name: 'balanced', strategy: 'percentile', description: 'For most services' },
  { name: 'conservative', strategy: 'percentile', description: 'More room for services that must not slow down' },
  { name: 'spiky-web', strategy: 'dsp', description: 'For traffic that follows the time of day' },
];

const fitProfiles = ({ scenario, fleet, ago }: MockContext): Schemas['FitProfile'][] =>
  scenario.clusters.flatMap((cluster) =>
    PROFILES.map(({ name, strategy, description }, i) => ({
      cluster,
      namespace: 'sartor-system',
      name,
      strategy,
      displayName: name,
      description,
      priority: 10 * i,
      parameters: { requestsBuffer: 20 },
      workloads: fleet.workloads.filter((w) => w.cluster === cluster && w.fitProfile === name).length,
      validation: { strategyValid: true, parametersValid: true, checkedAt: ago(1) },
    })),
  );

const STRATEGIES: Schemas['Strategy'][] = [
  { name: 'percentile', displayName: 'Percentile', description: 'A percentile of the usage, plus a buffer', parametersSchema: {}, exampleParameters: {} },
  { name: 'dsp', displayName: 'Signal', description: 'Finds patterns that repeat', parametersSchema: {}, exampleParameters: {} },
  { name: 'arima', displayName: 'ARIMA', description: 'Continues the trend of the usage', parametersSchema: {}, exampleParameters: {} },
];

const settings = (): Schemas['Settings'] => ({
  name: 'default',
  metricsSource: { type: 'prometheus', url: 'http://prometheus.monitoring:9090', connected: true },
  gitProvider: { type: 'github', connected: false, reason: 'TokenExpired', message: 'The token expired on 2026-12-28.' },
  argoCD: { enabled: true, connected: true },
  flux: { enabled: true },
  openCost: { enabled: true, connected: true, url: 'http://opencost:9003' },
  analysisWindow: '168h',
  safetyRails: { minCPU: '50m', minMemory: '64Mi' },
  pullRequests: { cooldownPeriod: '24h', minChangePercent: 10, maxChangePercent: 50, baseBranch: 'main', labels: ['sartor'] },
});

const orMissing = (found: object | undefined) => found ?? problem(404, 'not_found', 'There is nothing with this name');

export const setupRoutes: MockRoute[] = [
  { path: '/policies', answer: withDatabase((context) => ({ items: policies(context) })) },
  { path: '/policies/:policy', answer: withDatabase((context) => orMissing(policies(context).find((p) => p.name === context.params.policy))) },
  { path: '/policy-presets', answer: withDatabase(() => ({ items: [] }) satisfies Schemas['PolicyPresetList']) },
  { path: '/fit-profiles', answer: (context) => ({ items: fitProfiles(context) }) satisfies Schemas['FitProfileList'] },
  { path: '/clusters/:cluster/namespaces/:namespace/fit-profiles/:name', answer: (context) => orMissing(fitProfiles(context).find((f) => f.cluster === context.params.cluster && f.name === context.params.name)) },
  { path: '/strategies', answer: () => ({ items: STRATEGIES }) },
  { path: '/strategies/:name', answer: ({ params }) => orMissing(STRATEGIES.find((s) => s.name === params.name)) },
  { path: '/settings', answer: settings },
];
