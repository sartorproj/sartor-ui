import { expect, test } from '@playwright/test';
import { besideNavigation, open, problems, SIZES, type Theme, type View } from './open';

const WORKLOAD = '/clusters/prod-east/namespaces/shop/workloads/Deployment/checkout-api';

/** One of each kind of page. The name is the one of its picture. */
const PAGES: Record<string, string> = {
  home: '/',
  clusters: '/clusters',
  cluster: '/clusters/prod-west',
  'new-cluster': '/new-cluster',
  workloads: '/workloads',
  workload: WORKLOAD,
  'workload-sizing': `${WORKLOAD}/sizing`,
  'workload-usage': `${WORKLOAD}/usage`,
  'workload-scaling': `${WORKLOAD}/scaling`,
  'workload-settings': `${WORKLOAD}/settings`,
  changes: '/changes',
  change: '/changes/chg_4',
  policies: '/policies',
  'new-policy': '/new-policy',
  policy: '/policies/production-guardrails',
  overrides: '/overrides',
  'fit-profiles': '/fitprofiles',
  'fit-profile': '/clusters/prod-east/namespaces/sartor-system/fit-profiles/balanced',
  savings: '/savings',
  'not-followed': '/workloads/not-followed',
  'left-out': '/workloads/left-out',
  'node-blockers': '/node-blockers',
  nodes: '/node-blockers/nodes',
  costs: '/savings/costs',
  generator: '/generator',
  access: '/access',
  'access-rule': '/access/shop-operators',
  audit: '/audit',
  settings: '/settings',
};

const VIEWS = (['light', 'dark'] as Theme[]).flatMap((theme) => (Object.keys(SIZES) as Array<keyof typeof SIZES>).map((size) => ({ theme, size })));

for (const [name, path] of Object.entries(PAGES)) {
  for (const view of VIEWS) {
    test(`${name}, ${view.size}, ${view.theme}`, async ({ page }) => {
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await open(page, path, view);
      // The dark phone has nothing that the other three don't show, and pictures make the repository large.
      if (view.size === 'wide' || view.theme === 'light') await expect.soft(page).toHaveScreenshot(`${name}-${view.size}-${view.theme}.png`, await besideNavigation(page));
      expect.soft(await problems(page)).toEqual([]);
      expect.soft(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'wider than the screen').toBeLessThanOrEqual(0);
      expect(errors).toEqual([]);
    });
  }
}

/** What a page looks like when something is missing. */
const STATES: Array<[name: string, path: string, view: View]> = [
  ['empty-home', '/', { scenario: 'empty' }],
  ['empty-workloads', '/workloads', { scenario: 'empty' }],
  ['empty-savings', '/savings', { scenario: 'empty' }],
  ['empty-not-followed', '/workloads/not-followed', { scenario: 'empty' }],
  ['limited-savings', '/savings', { scenario: 'limited' }],
  ['one-workloads', '/workloads', { scenario: 'one' }],
  ['empty-changes', '/changes', { scenario: 'empty' }],
  ['filtered-changes', '/changes?q=nothing-like-this', {}],
  ['new-workload', '/clusters/prod-east/namespaces/platform/workloads/Deployment/event-relay', {}],
  ['starved-workload', '/clusters/prod-east/namespaces/payments/workloads/Deployment/fraud-scoring', {}],
  ['applying', '/changes/without-git', { scenario: 'applying' }],
  ['applying-phone', '/changes/without-git', { scenario: 'applying', size: 'phone' }],
  ['applying-dark', '/changes/without-git', { scenario: 'applying', theme: 'dark' }],
  ['applying-off', '/changes/without-git', {}],
  ['applying-change', '/changes/chg_2', { scenario: 'applying' }],
  ['applying-undone', '/changes/chg_4', { scenario: 'applying' }],
  ['applying-new-policy', '/new-policy', { scenario: 'applying' }],
  ['risky-pull-request', '/clusters/prod-east/namespaces/shop/workloads/Deployment/cart', {}],
  ['missing-workload', '/clusters/prod-east/namespaces/shop/workloads/Deployment/nothing-here', {}],
  ['empty-node-blockers', '/node-blockers', { scenario: 'empty' }],
  ['filtered-node-blockers', '/node-blockers?search=nothing-like-this', {}],
  ['nodb-node-blockers', '/node-blockers', { scenario: 'nodb' }],
  ['nodb-policies', '/policies', { scenario: 'nodb' }],
  ['viewer-policies', '/policies', { scenario: 'viewer' }],
  ['viewer-access', '/access', { scenario: 'viewer' }],
  ['nodb-audit', '/audit', { scenario: 'nodb' }],
  ['limited-costs', '/savings/costs', { scenario: 'limited' }],
  ['down-home', '/', { scenario: 'down' }],
  ['old-home', '/', { scenario: 'old' }],
  ['fresh', '/', { scenario: 'fresh' }],
  ['fresh-admin', '/', { scenario: 'fresh-admin' }],
  ['fresh-nometrics', '/', { scenario: 'fresh-nometrics' }],
  ['fresh-noatelier', '/', { scenario: 'fresh-noatelier' }],
  ['fresh-settings', '/settings', { scenario: 'fresh' }],
  ['failing-settings', '/settings', { scenario: 'fresh-nometrics' }],
  ['fresh-policies', '/policies', { scenario: 'fresh-admin' }],
  ['viewer-new-cluster', '/new-cluster', { scenario: 'viewer' }],
  ['missing-cluster', '/clusters/nothing-here', {}],
  ['missing-page', '/nothing-here', {}],
];

for (const [name, path, view] of STATES) {
  test(`${name}`, async ({ page }) => {
    await open(page, path, view);
    await expect.soft(page).toHaveScreenshot(`state-${name}.png`, await besideNavigation(page));
    expect(await problems(page)).toEqual([]);
  });
}
