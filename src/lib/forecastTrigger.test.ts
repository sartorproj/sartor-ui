import { describe, expect, test } from 'bun:test';
import { forecastTriggerView } from './forecastTrigger';
import type { Schemas } from './v2/client';

type Trigger = Schemas['ForecastTrigger'];

const view = (trigger: Trigger) => forecastTriggerView(trigger);
const live = { url: 'http://sartor-forecast.example.svc/v1/apps/example-api', lastReadAt: '2026-01-08T10:00:00Z', fallback: true };
const forecast = { pods: 7, reason: 'Forecast', validUntil: '2026-01-09T10:00:00Z' };
const fact = (trigger: Trigger, label: string) => view(trigger).facts.find((f) => f.label === label);

describe('state of the trigger', () => {
  test('in use only while the agent answers with the forecast', () => {
    expect(view({ ...live, state: 'read', answer: forecast })).toMatchObject({ label: 'In use', tone: 'good', reason: undefined, warning: undefined });
    const idle = view({ ...live, state: 'read', answer: { pods: 0, reason: 'ClockWrong' } });
    expect(idle).toMatchObject({ label: 'Read, adds no pods', tone: 'warn' });
    expect(idle.text).not.toContain('also scales');
  });

  test('nothing about reads before the ScaledObject has it', () => {
    for (const state of ['notAdded', 'proposed', 'removed'] as const) expect(view({ ...live, state, answer: forecast }).facts).toEqual([]);
  });

  test('merged, but not in the cluster yet', () => {
    const merged = view({ ...live, state: 'starting', reason: { code: 'NotDeployed', message: '' } as unknown as Schemas['ForecastReason'], fallback: false, answer: forecast });
    expect(merged).toMatchObject({ label: 'Merged, not applied in the cluster yet', tone: 'info', facts: [], warning: undefined });
    expect(merged.reason).toContain('hasn’t applied the merged file yet');
    expect(view({ ...live, state: 'starting' }).label).toBe('Starting');
  });

  test('a state of a newer server stays readable', () => {
    expect(view({ state: 'constructor' as Trigger['state'] })).toMatchObject({ label: 'constructor', tone: 'neutral', text: '' });
  });
});

describe('reason', () => {
  const reason = (code: string, message = '') => view({ state: 'notAdded', reason: { code, message } as Schemas['ForecastReason'] }).reason;

  test('the message of the server, then the own text, then the code', () => {
    expect(reason('NoAddress', 'Turn it on.')).toBe('Turn it on.');
    expect(reason('NoAddress')).toContain('--forecast-bind-address');
    expect(reason('NoKeda')).toBe('KEDA isn’t installed in the cluster.');
    expect(reason('SomethingNew')).toBe('SomethingNew');
    expect(reason('toString')).toBe('toString');
  });
});

describe('answer', () => {
  test('pods and how long they count', () => {
    expect(fact({ ...live, state: 'read', answer: forecast }, 'The agent answers')).toMatchObject({ value: '7 pods', note: expect.stringMatching(/^at most until .*without a newer forecast$/) });
    expect(fact({ ...live, state: 'read', answer: { pods: 1, reason: 'Forecast' } }, 'The agent answers')).toEqual({ label: 'The agent answers', value: '1 pod', note: undefined });
  });

  test('why it is 0', () => {
    const note = (code: string) => fact({ ...live, state: 'leftOver', answer: { pods: 0, reason: code } }, 'The agent answers')?.note;
    expect(note('Expired')).toBe('the last forecast is too old, so the other triggers decide');
    expect(note('SomethingNew')).toBe('SomethingNew, so the other triggers decide');
  });

  test('never read', () => {
    expect(fact({ state: 'notRead' }, 'Last read by KEDA')).toEqual({ label: 'Last read by KEDA', value: 'Never', note: undefined });
  });
});

describe('fallback', () => {
  const title = (state: Trigger['state'], fallback?: boolean) => view({ state, fallback }).warning?.title;

  test('a warning only when it is known to be missing', () => {
    for (const state of ['starting', 'read', 'notRead', 'leftOver'] as const) {
      expect(title(state, false)).toBe('The ScaledObject has no fallback');
      expect(title(state, true)).toBeUndefined();
      expect(title(state)).toBeUndefined();
    }
  });

  test('before the merge it is about the pull request, and without one there is nothing to say', () => {
    expect(title('proposed', false)).toBe('The ScaledObject has no fallback now');
    expect(view({ state: 'proposed', fallback: false }).warning?.detail).toContain('KEDA 2.17 or newer');
    expect(view({ state: 'read', fallback: false }).warning?.detail).toContain('older KEDA');
    expect(title('notAdded', false)).toBeUndefined();
    expect(title('removed', false)).toBeUndefined();
  });

  test('closed or merged pull requests are not waiting for the merge', () => {
    expect(forecastTriggerView({ state: 'proposed', fallback: false }, { label: 'PR #3', state: 'closed' })).toMatchObject({ label: 'Pull request closed', warning: undefined });
    expect(forecastTriggerView({ state: 'proposed', fallback: false }, { label: 'PR #3', state: 'merged' })).toMatchObject({ label: 'Merged', warning: undefined });
  });

  test('removed from Git still shows facts while KEDA recently read it', () => {
    const now = Date.parse('2026-12-31T12:05:00Z');
    const v = forecastTriggerView(
      { state: 'removed', lastReadAt: '2026-12-31T12:04:00Z', answer: { pods: 3, reason: 'Forecast' }, url: 'http://a/v1/ns/web' },
      undefined,
      now,
    );
    expect(v.label).toBe('Removed from Git');
    expect(v.text).toContain('cluster still has it');
    expect(v.facts.length).toBe(3);
  });

  test('live trigger with KedaTooOld is warned, not green In use', () => {
    const v = view({ state: 'read', reason: { code: 'KedaTooOld', message: '' }, answer: { pods: 3, reason: 'Forecast' } });
    expect(v.label).toBe('Update KEDA');
    expect(v.tone).toBe('warn');
  });

  test('explains KedaTooOld when the server sends no message', () => {
    const v = view({ state: 'notAdded', reason: { code: 'KedaTooOld', message: '' } });
    expect(v.reason).toContain('KEDA before 2.17');
    expect(v.reason).toContain('2.17 or newer');
  });

  test('explains ReadByAnother with 1 pod and shows SharedFile reason on read', () => {
    const v = view({
      state: 'read',
      answer: { pods: 1, reason: 'ReadByAnother' },
      reason: { code: 'SharedFile', message: 'Cluster west shares the file and has no agent' },
    });
    expect(v.label).toBe('Read, adds no pods');
    expect(v.facts[0]).toEqual({ label: 'The agent answers', value: '1 pod', note: 'the trigger of another ScaledObject reads this forecast, so the other triggers decide' });
    expect(v.reason).toBe('Cluster west shares the file and has no agent.');
  });
});
