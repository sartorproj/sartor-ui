import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useLocation } from 'react-router';
import { errorMessage } from '@/components/detail/usageQueries';
import { useFeature } from '@/components/FeatureState';
import { Pill } from '@/components/ops';
import { Panel } from '@/components/Page';
import { State } from '@/components/State';
import { Button } from '@/components/ui/button';
import { duration, evidenceNote, hasEvidence, logsNote, onlyBefore, serviceName } from '@/lib/alerts';
import { pluralCount } from '@/lib/format';
import { mayReadLogs } from '@/lib/rights';
import { useServer } from '@/lib/server';
import type { Schemas } from '@/lib/v2/client';
import { alertLogsQuery } from '@/lib/v2/queries';

const lineTime = (time: string) => new Date(time).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' });

function ContainerLog({ log, early, now }: { log: Schemas['ContainerLogs']; early: ReturnType<typeof onlyBefore>; now: number }) {
  const label = `${log.container} in ${log.pod}${log.previous ? ', before the last restart' : ''}`;
  return (
    <section aria-label={label} className="border-t border-border">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5">
        <h3 className="font-medium [overflow-wrap:anywhere]">{log.container}</h3>
        <span className="text-13 text-muted-foreground [overflow-wrap:anywhere]">{log.pod}</span>
        {log.previous && <Pill>Before the last restart</Pill>}
      </div>
      {early && log.lines.length > 0 && <p className="bg-warn/10 px-4 py-2 font-medium text-warn">{early === 'certain' ? 'All of these lines are from before the alert.' : 'These lines can all be from before the alert.'}</p>}
      {log.lines.length === 0 ? (
        <p className="px-4 pb-3 text-muted-foreground">This container wrote no lines at that time.</p>
      ) : (
        <pre tabIndex={0} aria-label={`Lines of ${label}`} className="max-h-96 overflow-auto bg-sunk px-4 py-3 font-mono text-xs leading-5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring">
          {log.lines.map((line, i) => (
            <div key={i}>
              {line.time && <span className="select-none pr-3 text-muted-foreground">{lineTime(line.time)}</span>}
              {line.text}
            </div>
          ))}
        </pre>
      )}
      <p className="px-4 py-2 text-13 text-muted-foreground">
        {[
          early === 'certain' ? 'There were more lines after these.' : log.truncated && (early ? 'There were more lines.' : 'There were more lines before these.'),
          log.redacted > 0 && `${pluralCount(log.redacted, 'value')} removed.`,
          `Read from ${log.source === 'agent' ? 'the agent' : serviceName(log.source)}.`,
          log.expiresAt && `Deleted in ${duration(Date.parse(log.expiresAt) - now)}.`,
        ]
          .filter(Boolean)
          .join(' ')}
      </p>
    </section>
  );
}

/** The lines are only read on request, because the server writes down who read them. */
export function LogsPanel({ alert, evidence, now }: { alert: Schemas['AlertDetail']; evidence?: Schemas['LogEvidence']; now: number }) {
  const { info } = useServer();
  const enabled = useFeature('alertLogs');
  const { hash } = useLocation();
  const panel = useRef<HTMLDivElement>(null);
  const { data, error, isFetching, refetch } = useQuery(alertLogsQuery(alert.id, alert.generation));
  const linked = hash === '#logs';
  // The panels above grow when the evidence is there.
  const placed = !!evidence;
  useEffect(() => {
    if (!linked) return;
    panel.current?.scrollIntoView();
    panel.current?.focus({ preventScroll: true });
  }, [linked, enabled, placed]);
  if (!enabled) return null;

  const allowed = mayReadLogs(info, alert.workload ?? { cluster: alert.cluster });
  const known = evidence && !hasEvidence(evidence) ? evidenceNote(evidence) : undefined;
  const note = data && logsNote(data);
  const open = !!info && !info.caller.authenticated;
  return (
    <div id="logs" ref={panel} tabIndex={-1} className="scroll-mt-4 rounded-lg focus:outline-none focus-visible:outline-2 focus-visible:outline-ring">
      <Panel title="Logs" note={data ? undefined : evidence?.lines !== undefined && pluralCount(evidence.lines, 'line')} flush>
        {!allowed ? (
          <State kind="forbidden" title="Viewers can't read logs">Logs can contain more than a viewer may see. It needs the role operator, approver or admin for this workload.</State>
        ) : data ? (
          <>
            {note && <State kind={note.kind} title={note.title}>{data.message}</State>}
            {data.items.length === 0 && !note && (
              data.message
                ? <State kind="empty" title="No lines to show">{data.message}</State>
                : <State kind="empty" title="No container wrote anything at that time" />
            )}
            {data.items.length > 0 && !note && data.message && (
              <p className="border-t border-border px-4 py-2.5 text-13 text-muted-foreground [overflow-wrap:anywhere]">{data.message}</p>
            )}
            {data.items.map((log) => (
              <ContainerLog key={[log.pod, log.container, log.previous].join('/')} log={log} early={onlyBefore(data.message, log)} now={now} />
            ))}
            <p className="border-t border-border px-4 py-2.5 text-13 text-muted-foreground">What looks like a password or personal data was removed, but nothing finds all of it.</p>
          </>
        ) : evidence?.status === 'noWorkload' && known ? (
          <State kind={known.kind} title={known.title}>{evidence.message}</State>
        ) : (
          <div className="grid justify-items-start gap-3 px-4 pb-4">
            {known && <State kind={known.kind} title={`When the alert started: ${known.title.charAt(0).toLowerCase()}${known.title.slice(1)}`} className="px-0 pt-0 pb-1">{evidence?.message}</State>}
            <p className="max-w-[70ch] text-muted-foreground">The last lines of the containers from around the start of the alert. Sartor writes down who reads them.</p>
            {!!error && <p role="alert" className="text-bad [overflow-wrap:anywhere]">Could not load the logs: {errorMessage(error)}</p>}
            <Button variant="outline" disabled={isFetching} onClick={() => refetch()}>{isFetching ? 'Loading…' : known ? 'Try to read the logs' : 'Show the logs'}</Button>
          </div>
        )}
        {allowed && open && <p className="border-t border-border px-4 py-2.5 text-13 text-warn">This server has no sign-in, so everyone who can open this UI can read these logs.</p>}
      </Panel>
    </div>
  );
}
