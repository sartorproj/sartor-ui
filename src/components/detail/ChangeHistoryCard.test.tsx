import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Tailoring } from '@/lib/api';
import { changeHistory } from '@/lib/changeHistory';
import { CHANGE_RECORDS } from '@/lib/serverContract.fixtures';
import { ChangeHistoryCard } from './ChangeHistoryCard';

const history = (changes: unknown) => changeHistory({ status: { changes } } as unknown as Pick<Tailoring, 'status'>);
const [RECORD] = CHANGE_RECORDS;
const html = (changes: unknown) => renderToStaticMarkup(<ChangeHistoryCard changes={history(changes)} />);
const text = (changes: unknown) => html(changes).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('changeHistory', () => {
  test('a server without records has no history', () => {
    for (const raw of [undefined, null, {}, 'x', [null, 'x']]) expect(history(raw)).toEqual([]);
  });

  test('compares the values before and after', () => {
    const [c] = history(CHANGE_RECORDS);
    expect(c).toMatchObject({ title: 'PR #12', state: 'merged', commit: '6f1c2d9', url: RECORD.prUrl });
    expect(c.containers[0].values.map((v) => [v.label, v.before, v.written, v.change, v.tone])).toEqual([
      ['CPU request', '1000m', '500m', '−500m', 'good'],
      ['Memory request', '1Gi', '0.75Gi', '−0.25Gi', 'good'],
      ['Memory limit', '2Gi', '1Gi', '−1Gi', 'good'],
    ]);
    expect(c.total).toBe('CPU −1.5 cores · Memory −768Mi requested at 3 pods');
  });

  test('a value that was not set before is new and not part of the total', () => {
    const [c] = history([{ ...RECORD, before: [{ name: 'app' }] }]);
    expect(c.containers[0].values[0]).toMatchObject({ before: 'none set', change: 'new' });
    expect(c.total).toBeUndefined();
  });

  test('without a replica count the total is per pod', () => {
    expect(history([{ ...RECORD, replicas: undefined }])[0].total).toContain('requested per pod');
    expect(history([{ ...RECORD, replicas: 0 }])[0].total).toContain('requested per pod');
  });

  test('GitLab merge requests are called MRs', () => {
    expect(history([{ ...RECORD, provider: 'gitlab' }])[0].title).toBe('MR !12');
  });

  test('only web links become links', () => {
    expect(html([{ ...RECORD, prUrl: 'javascript:alert(1)' }])).not.toContain('href');
    expect(html(CHANGE_RECORDS)).toContain(`href="${RECORD.prUrl}"`);
  });
});

describe('ChangeHistoryCard', () => {
  test('shows the result after the merge with its evidence', () => {
    const shown = text(CHANGE_RECORDS);
    expect(shown).toContain('Verified No OOM kills and no added cpu throttling in the 3 days after the rollout.');
    expect(shown).toContain('OOM kills None → to None');
    expect(shown).toContain('CPU throttling No CPU limit → to No CPU limit');
    expect(shown).toContain('In the 7 days before the merge → since the rollout.');
  });

  test('a container without signals is unknown, not fine', () => {
    const [v] = history([{ ...RECORD, baseline: [], verification: { phase: 'Inconclusive', after: [{ name: 'app', oomKills: 2 }] } }]).map((c) => c.verification);
    expect(v?.evidence).toEqual([
      {
        container: 'app',
        signals: [
          { label: 'OOM kills', before: 'Unknown', after: '2' },
          { label: 'CPU throttling', before: 'Unknown', after: 'Unknown' },
        ],
      },
    ]);
  });

  test('shows no evidence before both periods were read, and nothing on older servers', () => {
    expect(history([{ ...RECORD, verification: { phase: 'AwaitingRollout' } }])[0].verification).toMatchObject({ label: 'Awaiting rollout', evidence: [] });
    expect(history([{ ...RECORD, verification: { phase: 'Paused' } }])[0].verification).toMatchObject({ label: 'Paused', tone: 'neutral' });
    expect(history([{ ...RECORD, verification: undefined }])[0].verification).toBeUndefined();
    expect(text([{ ...RECORD, verification: undefined }])).not.toContain('since the rollout');
  });

  test('says when the values were not recorded', () => {
    expect(text([{ ...RECORD, before: [], written: [] }])).toContain('The values were not recorded for this change.');
  });

  test('explains why a change can stay open', () => {
    expect(text([{ ...RECORD, state: 'open' }])).toContain('--track-pull-requests');
    expect(text(CHANGE_RECORDS)).not.toContain('--track-pull-requests');
  });
});
