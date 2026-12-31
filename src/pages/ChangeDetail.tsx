import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, Hourglass, SearchX } from 'lucide-react';
import { Link, useParams } from 'react-router';
import { ApiProblem } from '@/components/ApiProblem';
import { ApprovalPanel } from '@/components/changes/ApprovalPanel';
import { PhasePill } from '@/components/changes/PhasePill';
import { ChangeValues } from '@/components/detail/ChangeHistoryCard';
import { Section } from '@/components/detail/primitives';
import { EmptyState, PageBody, PageHeader, PageLoading } from '@/components/ops';
import type { Tailoring } from '@/lib/api';
import { isOther, isPullRequest } from '@/lib/approval';
import { changeHistory } from '@/lib/changeHistory';
import { actorText, changePhase, waitText } from '@/lib/changePhase';
import { withClusters, workloadPath } from '@/lib/paths';
import { useSelectedClusters, useServer } from '@/lib/server';
import { changeRecord } from '@/lib/v2/adapters';
import { isMissing, type Schemas } from '@/lib/v2/client';
import { changeQuery } from '@/lib/v2/queries';

const when = (time: string) => new Date(time).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** Somebody else does this at the Git provider, so its time is when Sartor noticed it. */
const NOTICED: ReadonlySet<string> = new Set(['closed', 'ignored']);

function Events({ events, phase }: { events: Schemas['ChangeEvent'][]; /** Of the change now. */ phase: Schemas['ChangePhase'] }) {
  if (events.length === 0) return <p className="text-[13px] text-muted-foreground">Nothing was recorded for this change.</p>;
  return (
    <ol className="ml-1.5 border-l border-border">
      {events.map((e, i) => {
        const again = e.phase === 'opened' && events.slice(0, i).some((before) => NOTICED.has(before.phase));
        const message = e.message ?? (again ? 'The pull request was opened again' : i === events.length - 1 && e.phase === phase ? changePhase(e.phase).hint : undefined);
        return (
          <li key={`${e.time}-${i}`} className="relative pb-4 pl-5 last:pb-0">
            <span aria-hidden className="absolute -left-[5px] top-1.5 h-2.5 w-2.5 rounded-full border border-border bg-muted-foreground" />
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px]">
              <PhasePill phase={e.phase} />
              <time dateTime={e.time} title={new Date(e.time).toLocaleString()} className="text-muted-foreground">
                {when(e.time)}
              </time>
              <span className="min-w-0 text-subtle [overflow-wrap:anywhere]">{again || NOTICED.has(e.phase) ? 'noticed by' : 'by'} {actorText(e.actor)}</span>
            </div>
            {message && <p className="mt-1 text-[13px] text-muted-foreground [overflow-wrap:anywhere]">{message}</p>}
          </li>
        );
      })}
    </ol>
  );
}

export default function ChangeDetail() {
  const { change: id = '' } = useParams();
  return <ChangePage key={id} id={id} />;
}

function ChangePage({ id }: { id: string }) {
  const client = useQueryClient();
  const { showClusters, info } = useServer();
  const [selected] = useSelectedClusters();
  const { data: latest, error, refetch, isFetchedAfterMount } = useQuery(changeQuery(id));
  // While somebody can be about to approve it, nothing on the page changes by itself.
  const [shown, setShown] = useState(latest);
  const [compared, setCompared] = useState(false);
  const other = !!latest && isOther(shown, latest);
  if (latest && latest !== shown && !other) setShown(latest);
  if (isFetchedAfterMount && !compared) setCompared(true);
  const change = shown;
  const crumbs = [{ label: 'Changes', to: withClusters('/changes', selected) }, { label: change ? change.workload.name : 'Change' }];
  if (!change) {
    return (
      <>
        <PageHeader crumbs={crumbs} />
        {error ? (
          <PageBody>
            {isMissing(error) ? (
              <EmptyState icon={<SearchX />} title="There is no such change">
                If it was about to update an open pull request, it is now part of that one. It may also have been removed, or you may not see it.{' '}
                <Link to={withClusters('/changes', selected)} className="text-primary hover:underline">
                  All changes
                </Link>
              </EmptyState>
            ) : (
              <ApiProblem error={error} what="the change" onRetry={refetch} />
            )}
          </PageBody>
        ) : (
          <PageLoading label="Loading change" />
        )}
      </>
    );
  }
  const [view] = changeHistory({ status: { changes: [changeRecord(change)] } } as unknown as Pick<Tailoring, 'status'>);
  const w = change.workload;
  return (
    <>
      <PageHeader crumbs={crumbs} />
      <PageBody>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[12.5px] text-muted-foreground">
          <PhasePill phase={change.phase} />
          <span className="min-w-0 [overflow-wrap:anywhere]">
            {w.kind}{' '}
            <Link to={withClusters(workloadPath(w), selected)} className="font-mono text-primary hover:underline">
              {w.namespace}/{w.name}
              {w.component && `/${w.component}`}
            </Link>
            {showClusters && (
              <>
                {' '}
                in <span className="font-mono text-foreground">{w.cluster}</span>
              </>
            )}
          </span>
          {view.url ? (
            <a href={view.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
              {view.title} <ExternalLink className="h-3 w-3" />
            </a>
          ) : (
            (!change.approval || isPullRequest(change.approval)) && <span>{view.title}</span>
          )}
          {change.requestedBy && <span className="text-subtle [overflow-wrap:anywhere]">requested by {actorText(change.requestedBy)}</span>}
        </div>
        {change.waitingFor && !(change.waitingFor.code === 'approval' && change.approval) && (
          <p role="status" className="flex items-start gap-2 rounded-lg border border-info/30 bg-info/10 px-5 py-2.5 text-[13px] text-info">
            <Hourglass className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="min-w-0 [overflow-wrap:anywhere]">
              {waitText(change.waitingFor)}
              {change.waitingFor.until && ` Sartor goes on within a few minutes after ${when(change.waitingFor.until)}.`}
            </span>
          </p>
        )}
        {change.approval && (
          <ApprovalPanel
            // Another request starts without the comment and the problems of the one before.
            key={change.approval.digest}
            change={change}
            approval={change.approval}
            total={view.total}
            outdated={other || isMissing(error)}
            checking={!compared}
            onNewest={() => {
              setShown(latest);
              if (isMissing(error)) client.resetQueries({ queryKey: changeQuery(id).queryKey });
            }}
            onStale={refetch}
          />
        )}
        {/* The approval has the exact values. These are rounded, and only one of the two is approved. */}
        {change.approval?.state !== 'pending' && (
          <Section title="Requests and limits" description={view.total}>
            <ChangeValues change={view} />
          </Section>
        )}
        <Section title="What happened" description={info?.database === 'none' ? 'Without a database only the times of the change are known.' : 'The oldest first'}>
          <Events events={change.events} phase={change.phase} />
          {change.events.at(-1)?.phase !== change.phase && <p className="text-[13px] text-muted-foreground">{[changePhase(change.phase).label, changePhase(change.phase).hint].filter(Boolean).join(': ')}</p>}
        </Section>
      </PageBody>
    </>
  );
}
