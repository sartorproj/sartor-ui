import { describe, expect, test } from 'bun:test';
import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router';
import { ServerProvider } from '@/components/ServerProvider';
import type { Schemas } from '@/lib/v2/client';
import { handle } from '@/mocks/handle';
import type { ScenarioName } from '@/mocks/scenarios';
import { applyingItems } from './attention';
import ChangeDetail from './ChangeDetail';
import WithoutGit from './WithoutGit';

const NOW = Date.parse('2026-12-30T14:00:00Z');
const get = (path: string, scenario: ScenarioName) => handle({ method: 'GET', url: `/api/v2${path}` }, scenario, NOW).json();

async function show(node: ReactNode, scenario: ScenarioName, { url = '/', path = '*', change, applying }: { url?: string; path?: string; change?: string; applying?: Schemas['Applying'][] } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, retryOnMount: false } } });
  client.setQueryData(['v2', 'server-info'], await get('/server-info', scenario));
  client.setQueryData(['v2', 'clusters'], await get('/clusters', scenario));
  for (const a of applying ?? (await Promise.all(['prod-east', 'staging'].map((c) => get(`/clusters/${c}/applying`, scenario))))) client.setQueryData(['v2', 'applying', a.cluster], a);
  if (change) client.setQueryData(['v2', 'change', change], await get(`/changes/${change}`, scenario));
  const html = renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        <ServerProvider>
          <Routes>
            <Route path={path} element={node} />
          </Routes>
        </ServerProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { html, text: html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ') };
}

const detail = (id: string, scenario: ScenarioName = 'applying') => show(<ChangeDetail />, scenario, { url: `/changes/${id}`, path: '/changes/:change', change: id });
const labels = (html: string) => [...html.matchAll(/aria-label="([^"]+)"/g)].map((m) => m[1]);

describe('the page of the changes without Git', () => {
  test('shows each namespace with its state and changes', async () => {
    const { text } = await show(<WithoutGit />, 'applying');
    expect(text).toContain("3 workloads have values that aren't in Git. The changes are held up in 4 namespaces.");
    expect(text).toMatch(/shop On .*cart.*Trying one pod.*catalog.*Waiting for new pods/);
    expect(text).toContain('payments Paused by the agent');
    expect(text).toMatch(/platform Stopped .*Sam Rivera.*Sign-in is slow since yesterday\./);
    expect(text).toMatch(/media Stopped in the cluster .*kubectl patch appliedresources applied -n media/);
    expect(text).toMatch(/All changes in this cluster are paused\. .*The agent wasn't told yet/);
  });

  test('undoes one change at a time, never those of a namespace or cluster', async () => {
    const { html } = await show(<WithoutGit />, 'applying');
    const undo = labels(html).filter((l) => /undo/i.test(l));
    expect(undo).toEqual(['cart', 'catalog', 'pricing-worker'].map((w) => `Undo the change of shop/${w}`).concat('Undo the change of payments/fraud-scoring', 'Undo the change of shop/checkout-api'));
    expect(labels(html)).toContain('Stop in all of prod-east');
  });

  test('a stop can be neither paused nor stopped again, and one from the cluster not ended here', async () => {
    const all = labels((await show(<WithoutGit />, 'applying')).html);
    const of = (namespace: string) => all.filter((l) => l.endsWith(` in ${namespace}, prod-east`));
    expect(of('shop')).toEqual(['Pause in shop, prod-east', 'Stop in shop, prod-east']);
    expect(of('payments')).toEqual(['Go on in payments, prod-east', 'Stop in payments, prod-east']);
    expect(of('platform')).toEqual(['Go on in platform, prod-east']);
    expect(of('media')).toEqual([]);
  });

  test('a viewer sees all of it and no buttons', async () => {
    const { html, text } = await show(<WithoutGit />, 'applying-viewer');
    expect(text).toContain('payments Paused by the agent');
    expect(labels(html).filter((l) => /^(Undo|Pause|Stop|Go on) /.test(l))).toEqual([]);
  });

  test('says when no agent can, and when nothing was changed yet', async () => {
    expect((await show(<WithoutGit />, 'full')).text).toContain('No agent applies changes here It is off by default.');
    const applying = ['prod-east', 'staging'].map((cluster): Schemas['Applying'] => ({ cluster, canApply: cluster === 'staging', brakes: [], namespaces: [] }));
    const { text } = await show(<WithoutGit />, 'applying', { applying });
    expect(text).toMatch(/prod-east.*The agent can't apply changes now.*Nothing was changed yet/);
    expect(text.match(/The agent can't apply changes now/g)).toHaveLength(1);
  });
});

describe('the page of one change', () => {
  test('says how far it is, why pods are left out, and that Git differs', async () => {
    const { text } = await detail('chg_2');
    expect(text).toContain('Applied by The agent, without Git');
    expect(text).toContain('3 of 7 pods have the values');
    expect(text).toMatch(/The agent can't see how full the nodes are\. .*Running pods are not raised/);
    expect(text).toMatch(/The cluster differs from Git.*Open a pull request/);
    expect(text).not.toMatch(/merged/i);
  });

  test('while one pod is tried nothing differs from Git yet', async () => {
    const { text } = await detail('chg_1');
    expect(text).toContain('Undo');
    expect(text).not.toContain('The cluster differs from Git');
  });

  test('who undid it and why', async () => {
    const [bySartor, byPerson] = await Promise.all([detail('chg_4'), detail('chg_11')]);
    expect(bySartor.text).toMatch(/Sartor undid it, asked on .*More OOM kills than before.*don't lose any/);
    expect(byPerson.text).toMatch(/Sam Rivera undoes it, asked on .*Sign-in is slow since yesterday\./);
    for (const { html } of [bySartor, byPerson]) expect(html).not.toContain('</svg> Undo');
  });

  test('a viewer can neither undo it nor write it to Git', async () => {
    const { html } = await detail('chg_2', 'applying-viewer');
    expect(html).not.toContain('</svg> Undo');
    expect(html).not.toContain('Open a pull request');
  });

  test('a pull request has nothing of this', async () => {
    expect((await detail('chg_0')).text).not.toContain('In the cluster');
  });
});

describe('what needs attention', () => {
  test('pauses, stops and failures, each once', async () => {
    const items = applyingItems([await get('/clusters/prod-east/applying', 'applying'), await get('/clusters/staging/applying', 'applying')]);
    expect(items.map((i) => [i.id, i.tone])).toEqual([
      ['brake/prod-east/payments', 'bad'],
      ['brake/prod-east/platform', 'warn'],
      ['brake/prod-east/media', 'bad'],
      ['failed/chg_5', 'warn'],
      ['brake/staging', 'warn'],
    ]);
  });

  test('a stop that the agent refused comes first, and is not also called a stop', async () => {
    const prod: Schemas['Applying'] = await get('/clusters/prod-east/applying', 'applying');
    const brakes = [{ ...prod.brakes[0], error: 'no right to patch' }];
    const items = applyingItems([{ ...prod, brakes }]);
    expect(items[0]).toMatchObject({ id: 'brake-error/prod-east/platform', tone: 'bad', title: "The agent of prod-east didn't stop the changes in platform", text: 'no right to patch.' });
    expect(items.some((i) => i.id === 'brake/prod-east/platform')).toBe(false);
  });

  test('nothing when all is well', () => {
    expect(applyingItems([{ cluster: 'a', canApply: true, brakes: [], namespaces: [] }])).toEqual([]);
  });
});
