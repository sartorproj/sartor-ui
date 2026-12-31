import { afterEach, expect, test } from 'bun:test';
import { workload } from '@/lib/v2/testFixtures';
import { pullRequestsToCheck } from './attention';

const { fetch } = globalThis;
afterEach(() => {
  globalThis.fetch = fetch;
});

test('open pull requests with a warning, in the picked clusters', async () => {
  const ref = { cluster: 'example-east', namespace: 'apps', kind: 'Deployment' };
  const pullRequest = (over: object) => ({ provider: 'gitlab', number: 7, state: 'open', ...over });
  const items = [
    workload({ ...ref, name: 'risky', pullRequest: pullRequest({ warning: ' Check it: <b>too low</b>. ' }) }),
    workload({ ...ref, name: 'fine', pullRequest: pullRequest({}) }),
    workload({ ...ref, name: 'blank', pullRequest: pullRequest({ warning: ' ' }) }),
    workload({ ...ref, name: 'none', pullRequest: undefined }),
  ];
  const asked: string[] = [];
  globalThis.fetch = (async (input: Request | URL | string) => {
    asked.push(input instanceof Request ? input.url : String(input));
    return Response.json({ items, total: items.length, totals: {} });
  }) as unknown as typeof fetch;
  expect(await pullRequestsToCheck(['example-east'])).toEqual([
    {
      id: expect.any(String),
      title: 'risky has an open pull request to check, MR !7',
      text: 'example-east, apps. Check it: <b>too low</b>.',
      tone: 'warn',
      action: { label: 'Open the workload', to: '/clusters/example-east/namespaces/apps/workloads/Deployment/risky' },
    },
  ]);
  expect(asked).toHaveLength(1);
  expect(asked[0]).toContain('cluster=example-east');
});
