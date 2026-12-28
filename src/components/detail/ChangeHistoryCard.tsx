import { ExternalLink, GitPullRequest } from 'lucide-react';
import type { ChangeView } from '@/lib/changeHistory';
import { TONE_TEXT } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Pill, type PillTone } from '../ops';
import { Section } from './primitives';

const STATE_TONES: Record<string, PillTone> = { merged: 'good', open: 'info', closed: 'neutral' };

const day = (d: Date) => d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

function Change({ change }: { change: ChangeView }) {
  const multi = change.containers.length > 1;
  return (
    <li className="border-t border-border px-5 py-3 first:border-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px]">
        {change.url ? (
          <a href={change.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
            {change.title}
            <ExternalLink className="h-3 w-3" />
          </a>
        ) : (
          <span className="font-medium text-foreground">{change.title}</span>
        )}
        <Pill tone={Object.hasOwn(STATE_TONES, change.state) ? STATE_TONES[change.state] : 'neutral'}>
          <GitPullRequest />
          {change.state}
        </Pill>
        <span className="text-subtle">
          {[
            change.createdAt && `opened ${day(change.createdAt)}`,
            change.mergedAt && `merged ${day(change.mergedAt)}`,
            change.commit && `commit ${change.commit}`,
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
        {change.total && <span className="font-mono tabular-nums text-muted-foreground md:ml-auto">{change.total}</span>}
      </div>
      {change.containers.length === 0 ? (
        <p className="mt-1.5 text-[12px] text-subtle">The values were not recorded for this change.</p>
      ) : (
        change.containers.map((c) => (
          <div key={c.name} className="mt-2">
            {multi && <div className="mb-1 font-mono text-[11.5px] text-subtle">{c.name || '(unnamed)'}</div>}
            <dl className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2 lg:grid-cols-4">
              {c.values.map((v) => (
                <div key={v.field} className="min-w-0">
                  <dt className="text-[11px] text-subtle">{v.label}</dt>
                  <dd className="font-mono text-[12.5px] tabular-nums">
                    <span className="text-subtle">{v.before}</span>
                    <span aria-hidden className="text-subtle"> → </span>
                    <span className="sr-only"> to </span>
                    <span className="text-foreground">{v.written}</span>
                    <span className={cn('ml-2 text-[11.5px]', TONE_TEXT[v.tone])}>{v.change}</span>
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        ))
      )}
    </li>
  );
}

/** What Sartor wrote to Git for this workload: the values before and after, per pull or merge request. */
export function ChangeHistoryCard({ changes }: { changes: ChangeView[] }) {
  return (
    <Section id="changes" title="Change history" description="What Sartor wrote to Git for this workload, newest first. The last 10 are kept." bodyClassName="p-0">
      <ul>
        {changes.map((c) => (
          <Change key={c.key} change={c} />
        ))}
      </ul>
      {changes.some((c) => c.state === 'open') && (
        <p className="border-t border-border px-5 py-2.5 text-[11.5px] text-subtle">Without --track-pull-requests the controller does not notice a merge, and the change stays listed as open.</p>
      )}
    </Section>
  );
}
