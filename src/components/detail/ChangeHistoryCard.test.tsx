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
  test('says when the values were not recorded', () => {
    expect(text([{ ...RECORD, before: [], written: [] }])).toContain('The values were not recorded for this change.');
  });

  test('explains why a change can stay open', () => {
    expect(text([{ ...RECORD, state: 'open' }])).toContain('--track-pull-requests');
    expect(text(CHANGE_RECORDS)).not.toContain('--track-pull-requests');
  });
});
