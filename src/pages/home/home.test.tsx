import { describe, expect, test } from 'bun:test';
import type { AttentionItem } from '@/areas/types';
import type { Schemas } from '@/lib/v2/client';
import { agent, change, cluster, settingsOf } from '@/lib/v2/testFixtures';
import type { AtelierSummary } from '@/lib/api';
import { clusterItems } from '../clusters/attention';
import { connectionItems, usageState } from '../settings/attention';
import { missingAtStart } from './firstStart';
import { headline } from './headline';
import { regressionItems } from './regressions';
import { sortAttention } from './useAttention';

const NOW = Date.parse('2026-01-05T12:00:00Z');
const item = (id: string, tone: AttentionItem['tone'], since?: number): AttentionItem => ({ id, tone, since, title: id, text: '', action: { label: '', to: '/' } });

describe('the title of Home', () => {
  const source = (what: string) => ({ id: what, what, load: async () => [] });
  const of = (over: Partial<Parameters<typeof headline>[0]>, problems = 0) => headline({ items: [], checked: ['the workloads', 'the clusters'], failed: [], loading: false, ...over }, problems);
  const items = [{ ...item('a', 'bad'), source: source('the workloads') }, { ...item('b', 'warn'), source: source('the workloads') }];

  test('says that all is well only when everything could be checked', () => {
    expect(of({})).toEqual({ title: 'Nothing needs attention', sentence: 'Checked: the workloads and the clusters.' });
    expect(of({ failed: ['the clusters'] })).toEqual({ title: "Sartor couldn't check everything", sentence: 'Nothing is known about the clusters.' });
    expect(of({}, 1).title).toBe('The server has a problem');
    expect(of({ loading: true })).toEqual({ title: 'Home' });
  });

  test('counts, and claims nothing about what is unknown', () => {
    expect(of({ items })).toEqual({ title: '2 things need attention', sentence: 'About the workloads. Sartor found nothing else.' });
    expect(of({ items: items.slice(0, 1) }).title).toBe('1 thing needs attention');
    expect(of({ items, loading: true }).sentence).toBe('About the workloads. Sartor is still checking the rest.');
    for (const sentence of [of({ items, failed: ['the clusters'] }).sentence, of({ items }, 1).sentence]) expect(sentence).toBe('About the workloads.');
  });
});

test('the serious ones are first, then what has no beginning, then the newest', () => {
  const items = [item('old', 'bad', 1), item('warn', 'warn', 9), item('new', 'bad', 5), item('timeless', 'bad'), item('other', 'warn')];
  expect(sortAttention(items).map((i) => i.id)).toEqual(['timeless', 'new', 'old', 'other', 'warn']);
});

describe('the connections', () => {
  const of = (over: Partial<AtelierSummary>, waiting = '') => connectionItems(settingsOf({ prometheusConnected: true, gitProviderType: 'gitlab', gitProviderConnected: true, ...over } as AtelierSummary), waiting);

  test('an expired token is serious and says what waits for it', () => {
    const [git, ...rest] = of({ gitProviderConnected: false, gitProviderReason: 'TokenExpired', gitProviderMessage: 'the token expired on 2026-01-02' }, ' 3 changes wait for it.');
    expect(rest).toHaveLength(0);
    expect(git).toMatchObject({ tone: 'bad', title: "Sartor can't write to GitLab", text: 'the token expired on 2026-01-02. 3 changes wait for it.', action: { label: 'Renew the token', to: '/settings' } });
  });

  test('a token that expires soon is a warning', () => {
    expect(of({ gitProviderReason: 'TokenExpiresSoon', gitProviderMessage: 'It expires on 2026-01-09' })[0]).toMatchObject({ tone: 'warn', title: 'The token for GitLab expires soon' });
  });

  test('the metrics source has its own name and status', () => {
    const clickhouse = { type: 'clickhouse', url: 'https://clickhouse.example.com:8443', preset: 'otel' };
    expect(of({ prometheusConnected: false, metricsSource: { ...clickhouse, connected: true } } as never)).toEqual([]);
    expect(of({ metricsSource: { ...clickhouse, connected: false } } as never)[0]).toMatchObject({ tone: 'warn', title: 'ClickHouse may not be connected' });
    expect(of({ metricsSource: { ...clickhouse, connected: false, message: 'connection refused' } } as never)[0]).toMatchObject({ tone: 'bad', title: "Sartor can't read the usage from ClickHouse" });
    expect(of({ prometheusConnected: false })[0].title).toContain('Prometheus');
  });

  test('current usage outweighs a server that says the metrics are not connected', () => {
    const settings = settingsOf({ prometheusConnected: false } as AtelierSummary);
    const metrics = (usage: 'current' | 'none' | 'unknown') => connectionItems(settings, '', usage).filter((i) => i.id === 'metrics').map((i) => i.tone);
    expect(metrics('current')).toEqual([]);
    expect(metrics('none')).toEqual(['bad']);
    expect(metrics('unknown')).toEqual(['warn']);
  });

  test('usage is current when one of the last hours has some', () => {
    const timestamps = [5, 4, 3, 2, 1, 0].map((h) => NOW / 1000 - h * 3600);
    const report = (usage: Array<number | null>, over = {}) => usageState({ supported: true, partial: false, timestamps, cpu: { requested: [], limits: [], usage }, ...over } as never, NOW);
    expect(report([1, 1, 1, 1, 1, null])).toBe('current');
    expect(report([1, 1, 1, null, null, null])).toBe('none');
    expect(report([0, 0, 0, 0, 0, 0])).toBe('current');
    expect(report([], { partial: true })).toBe('unknown');
    expect(report([], { supported: false })).toBe('unknown');
  });

  test('an integration that is off is no problem, one that does not answer is', () => {
    expect(of({ openCostEnabled: false, openCostConnected: false })).toEqual([]);
    expect(of({ openCostEnabled: true, openCostConnected: false })[0].title).toBe("OpenCost doesn't answer");
    expect(of({ gitProviderType: '', gitProviderConnected: false })).toEqual([]);
  });
});

describe('the clusters', () => {
  const away = (name: string) => cluster(name, { agent: agent('disconnected', { lastSeenAt: '2026-01-05T07:00:00Z' }) });

  test('one that is away says since when its numbers are old', () => {
    const [one] = clusterItems([away('west'), cluster('east')], NOW);
    expect(one).toMatchObject({ title: 'west lost its agent', since: Date.parse('2026-01-05T07:00:00Z') });
    expect(one.text).toContain('Last contact 5 hours ago. Its numbers are from then.');
  });

  test('many with the same problem are one line', () => {
    const items = clusterItems(Array.from({ length: 80 }, (_, i) => away(`c-${i}`)), NOW);
    expect(items.map((i) => i.title)).toEqual(['80 clusters lost their agents']);
    expect(items[0].text).toContain('c-0, c-1, c-2, and 77 more.');
  });

  test('without agents there is nothing to check', () => expect(clusterItems([cluster('east'), cluster('west')], NOW)).toEqual([]));

  test('a token that nobody used, a problem it reports, and what it may not read', () => {
    const problem = { code: 'x', message: 'The disk is full', count: 1, firstAt: '2026-01-05T10:00:00Z', lastAt: '2026-01-05T11:00:00Z' } as unknown as Schemas['Agent']['problems'][number];
    const titles = (state: Schemas['AgentState'], over: Partial<Schemas['Agent']>) => clusterItems([cluster('west', { agent: agent(state, over) })], NOW).map((i) => i.title);
    expect(titles('waiting', { tokenExpiresAt: '2026-01-05T11:00:00Z' })).toEqual(['west never connected']);
    expect(titles('waiting', { tokenExpiresAt: '2026-01-05T13:00:00Z' })).toEqual([]);
    expect(titles('connected', { problems: [problem] })).toEqual(['west reports a problem']);
    expect(titles('connected', { missingCollectors: [{ kind: 'Application' }] as never })).toEqual(["Sartor can't read everything in west"]);
  });
});

describe('changes that made it worse', () => {
  const regressed = (id: string) => change({ id, phase: 'regressed', rolledOutAt: '2026-01-04T10:00:00Z', verification: { message: 'More OOM kills than before' } as never });

  test('lead to the change, and many to the list', () => {
    expect(regressionItems([regressed('chg/1'), change()])).toMatchObject([{ title: 'example-api runs worse after a change', text: 'example-east, apps. More OOM kills than before.', action: { to: '/changes/chg%2F1' } }]);
    const [many] = regressionItems(Array.from({ length: 5 }, (_, i) => regressed(`c${i}`)), true);
    expect(many).toMatchObject({ title: 'More than 5 workloads run worse after a change', action: { to: '/changes?phase=regressed&days=7' } });
  });
});

describe('the first start', () => {
  const counts = (total: number, skippedNoAnalysis = 0) => ({ total, included: total - skippedNoAnalysis, skippedNoAnalysis, skippedTargetNotFound: 0, skippedNoReplicas: 0, skippedNoCurrentRequest: 0 });
  const info = (caller: Partial<Schemas['Caller']> = {}, over: Partial<Schemas['ServerInfo']> = {}): Schemas['ServerInfo'] => ({ version: '1', cluster: 'east', database: 'ready', missing: [], caller: { role: 'admin', authenticated: true, ...caller }, ...over });

  test('stays until there is data and a policy', () => {
    expect(missingAtStart(info(), counts(0), 0)).toBe('workloads');
    expect(missingAtStart(info(), counts(3, 3), 1)).toBe('data');
    expect(missingAtStart(info(), counts(3, 1), 0)).toBe('policy');
    expect(missingAtStart(info(), counts(3, 1), 1)).toBeUndefined();
  });

  test('claims nothing that is unknown, and asks nobody for a policy who cannot write one', () => {
    expect(missingAtStart(info(), undefined, undefined)).toBeUndefined();
    expect(missingAtStart(info(), counts(3), undefined)).toBeUndefined();
    for (const server of [info({ role: 'viewer' }), info({ clusters: ['east'] }), info({ authenticated: false }), info({}, { database: 'none' })]) expect(missingAtStart(server, counts(3), 0)).toBeUndefined();
  });
});
