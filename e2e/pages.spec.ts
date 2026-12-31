import { expect, test } from '@playwright/test';
import { besideNavigation, open, problems, SIZES, type Theme, type View } from './open';

const WORKLOAD = '/clusters/prod-east/namespaces/shop/workloads/Deployment/checkout-api';

/** One of each kind of page. The name is the one of its picture. */
const PAGES: Record<string, string> = {
  overview: '/',
  clusters: '/clusters',
  workloads: '/tailorings',
  workload: WORKLOAD,
  changes: '/changes',
  change: '/changes/chg_4',
  policies: '/policies',
  policy: '/policies/production-guardrails',
  'fit-profiles': '/fitprofiles',
  analytics: '/analytics',
  discovery: '/discovery',
  costs: '/costs',
  generator: '/generator',
  settings: '/atelier',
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

for (const theme of ['light', 'dark'] as Theme[]) {
  test(`navigation, ${theme}`, async ({ page }) => {
    await open(page, '/changes', { theme });
    await expect(page.getByRole('navigation', { name: 'Main' })).toHaveScreenshot(`navigation-wide-${theme}.png`);
  });
}

/** What a page looks like when something is missing. */
const STATES: Array<[name: string, path: string, view: View]> = [
  ['empty-overview', '/', { scenario: 'empty' }],
  ['empty-workloads', '/tailorings', { scenario: 'empty' }],
  ['nodb-policies', '/policies', { scenario: 'nodb' }],
  ['viewer-policies', '/policies', { scenario: 'viewer' }],
  ['limited-costs', '/costs', { scenario: 'limited' }],
  ['down-overview', '/', { scenario: 'down' }],
  ['old-overview', '/', { scenario: 'old' }],
  ['missing-page', '/nothing-here', {}],
];

for (const [name, path, view] of STATES) {
  test(`${name}`, async ({ page }) => {
    await open(page, path, view);
    await expect.soft(page).toHaveScreenshot(`state-${name}.png`, await besideNavigation(page));
    expect(await problems(page)).toEqual([]);
  });
}
