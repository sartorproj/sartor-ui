import { ACTOR } from '../fleet.ts';
import { problem, type MockContext, type MockRoute, type Schemas } from '../types.ts';

const withDatabase = (answer: (context: MockContext) => object) => (context: MockContext) =>
  context.scenario.database === 'none' ? problem(501, 'database_required', 'This needs a server with a database') : answer(context);

function rules({ scenario, ago }: MockContext): Schemas['AccessRule'][] {
  if (scenario.empty) return [];
  return [
    {
      name: 'shop-operators',
      description: 'Operators for the shop namespace in production',
      subject: { type: 'apiKey', id: 'key_shop', name: 'shop-ci' },
      role: 'operator',
      clusters: ['prod-east', 'prod-west'],
      namespaces: ['shop'],
      source: 'api',
      revision: 2,
      createdAt: ago(720),
      updatedAt: ago(48),
      createdBy: ACTOR,
      updatedBy: ACTOR,
    },
    {
      name: 'staging-viewers',
      description: 'Read-only access to staging',
      subject: { type: 'apiKey', id: 'key_stage', name: 'staging-dashboard' },
      role: 'viewer',
      clusters: ['staging'],
      source: 'api',
      revision: 1,
      createdAt: ago(480),
      updatedAt: ago(480),
      createdBy: ACTOR,
      updatedBy: ACTOR,
    },
  ];
}

function keys({ scenario, ago }: MockContext): Schemas['ApiKeyList']['items'] {
  if (scenario.empty) return [];
  return [
    { id: 'key_shop', name: 'shop-ci', role: 'viewer', state: 'active', createdAt: ago(900), expiresAt: ago(-2000) },
    { id: 'key_stage', name: 'staging-dashboard', role: 'viewer', state: 'active', createdAt: ago(600), expiresAt: ago(-2000) },
  ];
}

function events({ scenario, ago }: MockContext): Schemas['AuditEvent'][] {
  if (scenario.empty) return [];
  return [
    {
      id: 'evt_1',
      time: ago(2),
      action: 'accessRule.updated',
      result: 'succeeded',
      actor: ACTOR,
      object: { type: 'accessRule', id: 'shop-operators', name: 'shop-operators' },
      operationId: 'op_1',
    },
    {
      id: 'evt_2',
      time: ago(18),
      action: 'policy.updated',
      result: 'succeeded',
      actor: ACTOR,
      object: { type: 'policy', id: 'production-guardrails', name: 'production-guardrails', cluster: 'prod-east' },
      operationId: 'op_2',
    },
    {
      id: 'evt_3',
      time: ago(45),
      action: 'override.updated',
      result: 'succeeded',
      actor: ACTOR,
      object: { type: 'workload', id: 'checkout-api', name: 'checkout-api', cluster: 'prod-east', namespace: 'shop' },
      operationId: 'op_3',
    },
  ];
}

export const accessRoutes: MockRoute[] = [
  { path: '/access-rules', answer: withDatabase((c) => ({ items: rules(c) })) },
  {
    path: '/access-rules/:rule',
    answer: withDatabase((c) => rules(c).find((r) => r.name === c.params.rule) ?? problem(404, 'not_found', `There is no access rule ${c.params.rule}`)),
  },
  { path: '/api-keys', answer: withDatabase((c) => ({ items: keys(c) })) },
  { path: '/audit-events', answer: withDatabase((c) => ({ items: events(c) })) },
];
