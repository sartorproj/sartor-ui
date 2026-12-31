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

// The page asks again after an answer, and a test can end before that one is there.
test.afterEach(({ page }) => page.unrouteAll({ behavior: 'ignoreErrors' }));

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

test('what the agent would apply is approved without anything about files', async ({ page }) => {
  await open(page, '/changes/chg_7', { scenario: 'applying' });
  const panel = page.getByRole('region', { name: 'Approval' });
  await expect(panel).toContainText('The agent, without Git');
  await expect(panel).toContainText('Nothing is written to Git');
  await expect(panel).toContainText('CPU request');
  for (const words of ['Everything that changes in Git', 'Pull request', 'Branch', 'Update the UI']) await expect(panel).not.toContainText(words);
  await expect(page.getByRole('button', { name: 'Undo' })).toHaveCount(0);
  await page.route('**/api/v2/changes/chg_7/approve', (route) =>
    route.fulfill({ status: 409, contentType: 'application/problem+json', json: { type: 'about:blank', title: 'Conflict', status: 409, code: 'requester_unknown', detail: 'x' } }),
  );
  await panel.getByRole('button', { name: 'Approve these values' }).click();
  await expect(panel.getByRole('alert')).toContainText('Nothing was approved: nobody knows who asked for this change.');
  expect(await problems(page)).toEqual([]);
});

test('nobody can approve what somebody unknown asked the agent for', async ({ page }) => {
  await page.route('**/api/v2/changes/chg_7', async (route) => {
    const change: Schemas['ChangeDetail'] = await (await route.fetch()).json();
    return route.fulfill({ json: { ...change, approval: { ...change.approval, requesterUnknown: true, mayDecide: { approve: false, reject: true, code: 'requester_unknown', message: 'x' } } } });
  });
  await open(page, '/changes/chg_7', { scenario: 'applying' });
  const panel = page.getByRole('region', { name: 'Approval' });
  await expect(panel).toContainText('It could be anybody who approves it, so nobody can.');
  await expect(panel).toContainText('Somebody has to ask again, signed in or with a personal token.');
  await expect(panel.getByRole('button', { name: 'Approve these values' })).toHaveCount(0);
  await expect(panel.getByRole('button', { name: 'Reject' })).toBeEnabled();
});

test('an annotation holds a change up, and the page says that pods keep the values', async ({ page }) => {
  await page.route('**/api/v2/changes/chg_2', async (route) => {
    const change: Schemas['ChangeDetail'] = await (await route.fetch()).json();
    return route.fulfill({ json: { ...change, applied: { ...change.applied, reason: 'OptedOut', message: 'The workload has the annotation sartor.sartorproj.io/write-back.' } } });
  });
  await open(page, '/changes/chg_2', { scenario: 'applying' });
  await expect(page.getByText('Held up')).toBeVisible();
  await expect(page.getByText(/Those that have the values keep them, and new pods still get them\. Undo the change/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Undo' })).toBeEnabled();
});

test('a policy says how changes are applied only where an agent can', async ({ page }) => {
  await open(page, '/new-policy');
  await expect(page.getByLabel('Changes', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Apply changes with')).toHaveCount(0);
  await open(page, '/new-policy', { scenario: 'applying' });
  await page.getByLabel('Apply changes with').click();
  await expect(page.getByRole('option')).toHaveText(['Left to other policies', 'A pull request', 'The agent, without Git']);
});
