import { expect, test, type Page } from '@playwright/test';
import { NOW } from '../playwright.config';
import type { Schemas } from '../src/mocks/types';
import { open, problems, SIZES } from './open';

/** The changes that agents apply without Git, as they are used. The mock server saves nothing, so these answers do. */

interface Sent {
  method: string;
  path: string;
  body: unknown;
}

const PERSON: Schemas['AuditActor'] = { kind: 'person', name: 'Sam Rivera' };

/** Answers what the page sends as the server would, and returns it. */
async function answer(page: Page, { refuse }: { refuse?: boolean } = {}): Promise<Sent[]> {
  const sent: Sent[] = [];
  let brakes: Schemas['Brake'][] | undefined;
  let undo: Schemas['ChangeUndo'] | undefined;
  const refusal = { status: 409, contentType: 'application/problem+json', json: { type: 'about:blank', status: 409, code: 'pull_request_refused', title: 'Conflict', detail: 'The file of this workload is not known.' } };
  await page.route('**/api/v2/**', async (route) => {
    const request = route.request();
    const { pathname, searchParams } = new URL(request.url());
    const path = pathname.replace('/api/v2', '');
    const method = request.method();
    if (method !== 'GET') sent.push({ method, path: path + (searchParams.size > 0 ? `?${searchParams}` : ''), body: request.postDataJSON() });
    if (method !== 'GET' && refuse) return route.fulfill(refusal);
    const applying = async (): Promise<Schemas['Applying']> => {
      const now: Schemas['Applying'] = await (await route.fetch({ method: 'GET', url: request.url().replace(/\/brake.*/, '/applying'), postData: undefined })).json();
      return { ...now, brakes: [...(brakes ?? []), ...now.brakes] };
    };
    if (path === '/clusters/prod-east/brake') {
      const namespace = searchParams.get('namespace') ?? undefined;
      brakes = method === 'DELETE' ? [] : [{ ...(namespace && { namespace }), ...(request.postDataJSON() as Schemas['BrakeInput']), by: PERSON, at: NOW }];
      return route.fulfill({ json: await applying() });
    }
    if (path === '/clusters/prod-east/applying') return route.fulfill({ json: await applying() });
    if (path.startsWith('/changes/chg_2')) {
      const change: Schemas['ChangeDetail'] = await (await route.fetch({ method: 'GET', url: request.url().replace(/chg_2.*/, 'chg_2'), postData: undefined })).json();
      if (path.endsWith('/undo')) undo = { requestedAt: NOW, requestedBy: PERSON, onlyMore: false, message: (request.postDataJSON() as Schemas['ChangeUndoInput']).message ?? '' };
      return route.fulfill({ json: undo ? { ...change, applied: { ...change.applied, undo } } : change });
    }
    return method === 'GET' ? route.fallback() : route.fulfill({ status: 500 });
  });
  return sent;
}

test('one change is undone after a question, and the page says who asked for it', async ({ page }) => {
  const sent = await answer(page);
  await open(page, '/changes/chg_2', { scenario: 'applying' });
  await page.getByRole('button', { name: 'Undo' }).click();
  const dialog = page.getByRole('dialog', { name: 'Undo the change of shop/catalog?' });
  await dialog.getByLabel('Why').fill('Slow since the change');
  expect(await problems(page)).toEqual([]);
  expect(sent).toEqual([]);
  await dialog.getByRole('button', { name: 'Undo the change' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(/Sam Rivera undoes it.*Slow since the change/)).toBeVisible();
  await expect(page.getByText("The agent wasn't told yet.")).toBeVisible();
  await expect(page.getByRole('button', { name: 'Undo' })).toHaveCount(0);
  expect(sent).toEqual([{ method: 'POST', path: '/changes/chg_2/undo', body: { message: 'Slow since the change' } }]);
});

test('Cancel changes nothing', async ({ page }) => {
  const sent = await answer(page);
  await open(page, '/changes/without-git', { scenario: 'applying' });
  await page.getByRole('button', { name: 'Stop in all of prod-east' }).click();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo the change of shop/cart' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(sent).toEqual([]);
});

for (const size of Object.keys(SIZES) as Array<keyof typeof SIZES>) {
  test(`a namespace is paused, and goes on again, ${size}`, async ({ page }) => {
    const sent = await answer(page);
    await open(page, '/changes/without-git', { scenario: 'applying', size });
    const shop = page.getByRole('region', { name: 'shop, prod-east' });
    await shop.getByRole('button', { name: 'Pause' }).click();
    await page.getByLabel('Why').fill('Load test');
    await page.getByRole('dialog').getByRole('button', { name: 'Pause' }).click();
    await expect(shop.getByText('Pauses soon')).toBeVisible();
    await expect(shop.getByText(/Paused by Sam Rivera .*Load test/)).toBeVisible();
    await shop.getByRole('button', { name: 'Go on' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Go on' }).click();
    await expect(shop.getByText('On', { exact: true })).toBeVisible();
    expect(sent).toEqual([
      { method: 'PUT', path: '/clusters/prod-east/brake?namespace=shop', body: { level: 'pause', reason: 'Load test' } },
      { method: 'DELETE', path: '/clusters/prod-east/brake?namespace=shop', body: null },
    ]);
  });
}

test('a whole cluster is stopped, with a warning about new pods', async ({ page }) => {
  const sent = await answer(page);
  await open(page, '/changes/without-git', { scenario: 'applying' });
  await page.getByRole('button', { name: 'Stop in all of prod-east' }).click();
  await expect(page.getByRole('dialog')).toContainText('New pods then start with the old values.');
  await page.getByRole('dialog').getByRole('button', { name: 'Stop' }).click();
  await expect(page.getByText('All changes in this cluster are stopped.')).toBeVisible();
  await expect(page.getByRole('region', { name: 'shop, prod-east' }).getByText('Stops soon')).toBeVisible();
  expect(sent).toEqual([{ method: 'PUT', path: '/clusters/prod-east/brake', body: { level: 'stop' } }]);
});

test('says why there is no pull request with the values', async ({ page }) => {
  await answer(page, { refuse: true });
  await open(page, '/changes/chg_2', { scenario: 'applying' });
  await page.getByRole('button', { name: 'Open a pull request' }).click();
  await expect(page.getByRole('alert')).toContainText('There is no pull request: The file of this workload is not known.');
  await expect(page.getByRole('button', { name: 'Open a pull request' })).toBeEnabled();
});

test('a policy says how changes are applied only where an agent can', async ({ page }) => {
  await open(page, '/new-policy');
  await expect(page.getByLabel('Changes', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Apply changes with')).toHaveCount(0);
  await open(page, '/new-policy', { scenario: 'applying' });
  await page.getByLabel('Apply changes with').click();
  await expect(page.getByRole('option')).toHaveText(['Left to other policies', 'A pull request', 'The agent, without Git']);
});
