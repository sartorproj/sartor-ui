import { expect, test, type Page, type Route } from '@playwright/test';
import { open, problems } from './open';

const CHANGE = '**/api/v2/changes/chg_26';

type Json = Record<string, unknown> & { approval: Record<string, unknown> };

/** Refuses the approval, and has `now` instead of the change from then on. */
async function refuse(page: Page, code: string, now: (change: Json) => Json) {
  let refused = false;
  const sent: unknown[] = [];
  await page.route(`${CHANGE}/approve`, (route: Route) => {
    refused = true;
    sent.push(route.request().postDataJSON());
    return route.fulfill({ status: 409, contentType: 'application/problem+json', json: { type: 'about:blank', title: 'Conflict', status: 409, code, detail: 'Not any more' } });
  });
  await page.route(CHANGE, async (route) => {
    const response = await route.fetch();
    const change = (await response.json()) as Json;
    return route.fulfill({ response, json: refused ? now(change) : change });
  });
  return sent;
}

const panel = (page: Page) => page.getByRole('region', { name: 'Approval' });
const approve = (page: Page) => panel(page).getByRole('button', { name: 'Approve these values' });

test('the second of two approvers is told that theirs did not count', async ({ page }) => {
  await refuse(page, 'already_decided', ({ approval, ...change }) => ({
    ...change,
    approval: { ...approval, mayDecide: undefined, state: 'approved', decision: { by: { kind: 'person', id: 'usr_bob', name: 'Bob Example' }, at: '2026-12-30T13:59:00Z' } },
  }));
  await open(page, '/changes/chg_26', { scenario: 'person' });
  await approve(page).click();
  await expect(panel(page).getByRole('alert')).toHaveText("Your approval didn't count: Bob Example approved the change before you.");
  await expect(approve(page)).toHaveCount(0);
  expect(await problems(page)).toEqual([]);
});

test('says what is different when the change is another one by now', async ({ page }) => {
  await refuse(page, 'change_differs', ({ approval, ...change }) => {
    const requests: Record<string, string> = { cpu: '333m', memory: '512Mi' };
    const fileChanges = (approval.fileChanges as { field: string; to: string }[]).map((e) => ({ ...e, to: (e.field.includes('resources.requests.') && requests[e.field.split('.').pop()!]) || e.to }));
    return { ...change, written: [{ name: 'app', requests }], approval: { ...approval, digest: 'digest-new', fileChanges } };
  });
  await open(page, '/changes/chg_26', { scenario: 'person' });
  await approve(page).click();
  const note = panel(page).getByRole('alert').filter({ hasText: 'This is different now' });
  await expect(note).toContainText('CPU request of app');
  await expect(note).toContainText('333m');
  await expect(approve(page)).toBeDisabled();
  expect(await problems(page)).toEqual([]);
  await expect(panel(page)).toHaveScreenshot('approval-differs.png');
  await note.getByRole('button', { name: 'Show it as it is now' }).click();
  await expect(panel(page).getByRole('alert')).toHaveCount(0);
  await expect(approve(page)).toBeEnabled();
});

test('an open page notices within seconds that an approved change waits again', async ({ page }) => {
  let state = 'approved';
  await page.route(CHANGE, async (route) => {
    const response = await route.fetch();
    const { approval, ...change } = (await response.json()) as Json;
    const decided = { state, mayDecide: undefined, decision: { by: { kind: 'person', id: 'usr_bob', name: 'Bob Example' }, at: '2026-12-30T13:59:00Z' } };
    return route.fulfill({ response, json: { ...change, approval: state === 'approved' ? { ...approval, ...decided } : { ...approval, digest: 'digest-new' } } });
  });
  await open(page, '/changes/chg_26', { scenario: 'person' });
  await expect(panel(page)).toContainText('Bob Example');
  await expect(approve(page)).toHaveCount(0);
  state = 'pending';
  await expect(panel(page)).toContainText('This was approved, but something changed before Sartor could write it.', { timeout: 10_000 });
  await expect(approve(page)).toBeEnabled();
  expect(await problems(page)).toEqual([]);
});

test('lists every value that changes in Git, and marks what else changes', async ({ page }) => {
  await open(page, '/changes/chg_26', { scenario: 'person' });
  const list = panel(page).getByRole('region', { name: 'Everything that changes in Git' });
  await expect(list.getByRole('listitem')).toHaveCount(8);
  await expect(list.getByRole('listitem').filter({ hasText: 'Also changes' })).toHaveCount(2);
  await expect(list).toContainText("2 values also change, but aren't among the calculated ones above.");
  await expect(list.getByRole('listitem').filter({ hasText: 'For Deployment report-worker in reports' })).toHaveCount(1);
  await expect(list).toContainText('This also changes something other than this workload: Deployment report-worker in reports.');
  expect(await problems(page)).toEqual([]);
});

test('somebody who can\'t see everything that changes can only reject it', async ({ page }) => {
  await open(page, '/changes/chg_26', { scenario: 'partial' });
  await expect(panel(page)).toContainText('Something else changes too, in a namespace that you can\u2019t see.');
  await expect(panel(page)).not.toContainText('report-worker');
  await expect(panel(page)).toContainText('You can reject this, but not approve it');
  await expect(approve(page)).toHaveCount(0);
  await expect(panel(page).getByRole('button', { name: 'Reject' })).toBeEnabled();
  expect(await problems(page)).toEqual([]);
  await expect(panel(page)).toHaveScreenshot('approval-partial.png');
});

test('says so when only the person who asked is another one', async ({ page }) => {
  const sent = await refuse(page, 'change_differs', ({ approval, ...change }) => ({ ...change, approval: { ...approval, requesterUnknown: false } }));
  await open(page, '/changes/chg_26', { scenario: 'person' });
  await approve(page).click();
  const note = panel(page).getByRole('alert').filter({ hasText: 'This is different now' });
  await expect(note.getByRole('listitem')).toHaveCount(2);
  await note.getByRole('button', { name: 'Show it as it is now' }).click();
  await expect(panel(page).getByRole('alert')).toHaveCount(0);
  await expect(approve(page)).toBeEnabled();
  expect(sent).toHaveLength(1);
});
