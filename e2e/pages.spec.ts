import { expect, test } from '@playwright/test';
import { besideNavigation, open, problems, SIZES, type Theme, type View } from './open';

const WORKLOAD = '/clusters/prod-east/namespaces/shop/workloads/Deployment/checkout-api';

/** One of each kind of page. The name is the one of its picture. */
const PAGES: Record<string, string> = {
  home: '/',
  clusters: '/clusters',
  workloads: '/workloads',
  workload: WORKLOAD,
  changes: '/changes',
  change: '/changes/chg_4',
  policies: '/policies',
  policy: '/policies/production-guardrails',
  overrides: '/overrides',
  'fit-profiles': '/fitprofiles',
  savings: '/savings',
  discovery: '/discovery',
  'node-blockers': '/node-blockers',
  nodes: '/node-blockers/nodes',
  costs: '/savings/costs',
  generator: '/generator',
  settings: '/settings',
  alerts: '/alerts',
  alert: '/alerts/alr_0',
  'alert-incomplete': '/alerts/alr_1',
  incidents: '/incidents',
  integrations: '/integrations',
  integration: '/integrations/kargo',
  'alert-routes': '/integrations/routes',
  'alert-route': '/integrations/routes/payments-on-call',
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
  ['nodb-policies', '/policies', { scenario: 'nodb' }],
  ['viewer-policies', '/policies', { scenario: 'viewer' }],
  ['limited-costs', '/savings/costs', { scenario: 'limited' }],
  ['down-home', '/', { scenario: 'down' }],
  ['old-home', '/', { scenario: 'old' }],
  ['empty-alerts', '/alerts', { scenario: 'empty' }],
  ['nodb-alerts', '/alerts', { scenario: 'nodb' }],
  ['limited-incidents', '/incidents', { scenario: 'limited' }],
  ['previous-integrations', '/integrations', { scenario: 'previous' }],
  ['hostile-alert', '/alerts/alr_5', { size: 'phone' }],
  ['viewer-alert', '/alerts/alr_0', { scenario: 'viewer' }],
  ['missing-page', '/nothing-here', {}],
];

for (const [name, path, view] of STATES) {
  test(`${name}`, async ({ page }) => {
    await open(page, path, view);
    await expect.soft(page).toHaveScreenshot(`state-${name}.png`, await besideNavigation(page));
    expect(await problems(page)).toEqual([]);
  });
}
