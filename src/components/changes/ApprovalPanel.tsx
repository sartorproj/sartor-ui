import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowRight, Check, X } from 'lucide-react';
import { Link } from 'react-router';
import { approvalState, decisionProblem, exactTarget, exactValues, isPullRequest, type Approval } from '@/lib/approval';
import { webUrl } from '@/lib/changeHistory';
import { actorText } from '@/lib/changePhase';
import { useServer } from '@/lib/server';
import { apiV2 } from '@/lib/v2/api';
import type { Schemas } from '@/lib/v2/client';
import { changeQuery } from '@/lib/v2/queries';
import { FormField } from '../FormField';
import { Pill } from '../ops';
import { Panel } from '../Page';
import { Button } from '../ui/button';
import { Textarea } from '../ui/textarea';

type Change = Schemas['Change'];

const when = (time: string) => new Date(time).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const MAX_COMMENT = 1000;

/** The values as the server sent them. Nothing is rounded or left out, because this is what is approved. */
function ExactValues({ change }: { change: Change }) {
  const { autoscaling } = change;
  return (
    <div className="space-y-4">
      {change.written.length === 0 && !autoscaling && <p className="text-13 text-warn">The server doesn&apos;t say which values this change has.</p>}
      {exactValues(change).map(({ container, values }) => (
        <div key={container}>
          <p className="mb-1.5 text-xs text-muted-foreground [overflow-wrap:anywhere]">
            Container <span className="font-mono text-foreground">{container}</span>
          </p>
          <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
            {values.map((v) => (
              <div key={v.what} className="min-w-0 text-13">
                <dt className="text-xs text-muted-foreground">{v.what}</dt>
                <dd className="flex flex-wrap items-center gap-x-1.5 font-mono [overflow-wrap:anywhere]">
                  <span className="text-muted-foreground">{v.before}</span>
                  {v.after === undefined ? (
                    <span className="font-sans text-xs text-muted-foreground">stays as it is</span>
                  ) : (
                    <>
                      <ArrowRight aria-label="to" className="h-3 w-3 shrink-0 text-muted-foreground" />
                      <span className="font-semibold text-foreground">{v.after}</span>
                    </>
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
      {autoscaling && (
        <div>
          <p className="mb-1.5 text-xs text-muted-foreground [overflow-wrap:anywhere]">
            Scaling targets in <span className="font-mono text-foreground">{autoscaling.path}</span>
          </p>
          <ul className="space-y-1.5 text-13">
            {autoscaling.targets.map((t, i) => (
              <li key={i} className="[overflow-wrap:anywhere]">
                {t.autoscaler.kind} {t.autoscaler.name}, {t.resource === 'cpu' ? 'CPU' : 'memory'}
                {t.container && ` of the container ${t.container}`}:{' '}
                <span className="font-mono">
                  <span className="text-muted-foreground">{exactTarget(t.before)}</span> <ArrowRight aria-label="to" className="inline h-3 w-3 text-muted-foreground" /> <span className="font-semibold">{exactTarget(t.after)}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

type Row = [string, React.ReactNode];

function Facts({ approval: a }: { approval: Approval }) {
  const url = webUrl(a.pullRequest?.url);
  const byPullRequest = isPullRequest(a);
  const rows: Row[] = [
    ['Applied with', byPullRequest ? 'A pull request' : <span className="font-mono">{a.applyWith}</span>],
    ...(a.repository ? [['Repository', <span className="font-mono">{a.repository}</span>] as Row] : []),
    ...(a.branch || byPullRequest ? [['Branch', a.branch ? <span className="font-mono">{a.branch}</span> : 'The default branch'] as Row] : []),
    ...(a.path ? [['File', <span className="font-mono">{a.path}</span>] as Row] : []),
    ...(byPullRequest ? [['Pull request', a.pullRequest ? <>Updates {url ? <a href={url} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">#{a.pullRequest.number}</a> : `#${a.pullRequest.number}`}, which is open</> : 'A new one'] as Row] : []),
    ['Asked for by', a.requesters.length > 0 ? `${a.requesters.map(actorText).join(', ')}${a.allowSelf ? ', who can also approve it' : ''}` : a.requesterUnknown ? "An API key whose person isn't known" : 'Sartor itself'],
    [
      'Required by',
      <ul>
        {a.policies.map((p) => (
          <li key={p.name}>
            <Link to={`/policies/${encodeURIComponent(p.name)}`} className="text-primary underline underline-offset-2">
              {p.name}
            </Link>
            <span className="text-muted-foreground">, changed by {actorText(p.updatedBy)} on {when(p.updatedAt)}</span>
          </li>
        ))}
      </ul>,
    ],
    ['Asked on', when(a.requestedAt)],
  ];
  if (a.expiresAt) rows.push([a.state === 'approved' ? 'Can be used until' : 'Decide until', when(a.expiresAt)]);
  if (a.decision) rows.push([a.state === 'rejected' ? 'Rejected by' : 'Approved by', `${actorText(a.decision.by)} on ${when(a.decision.at)}`]);
  if (a.decision?.comment) rows.push(['Comment', <span className="whitespace-pre-line">{a.decision.comment}</span>]);
  if (a.endedAt) rows.push(['Ended on', when(a.endedAt)]);
  if (a.message) rows.push(['Why it ended', a.message]);
  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-13">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="[overflow-wrap:anywhere]">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

const WHY_NOT: Record<string, string> = {
  session_required: 'Only somebody who signed in with a browser can approve this.',
  forbidden: 'To approve this, you need the role approver or admin for this workload.',
  own_request: 'You asked for this change, so somebody else has to approve it.',
};

/** Decides about exactly the change it is given: its digest goes along, and the server refuses any other. */
function Decide({ change, approval, onDecided, onStale }: { change: Change; approval: Approval; onDecided: () => void; onStale: () => void }) {
  const client = useQueryClient();
  const [comment, setComment] = useState('');
  const [missing, setMissing] = useState(false);
  const { approve = false, reject = false, code, message } = approval.mayDecide ?? {};
  const text = comment.trim();
  const decide = useMutation({
    mutationFn: ({ doing, digest, comment }: { doing: 'approve' | 'reject'; digest: string; comment: string }) =>
      doing === 'approve' ? apiV2.approveChange(change.id, { digest, ...(comment && { comment }) }) : apiV2.rejectChange(change.id, { digest, comment }),
    onSuccess: (decided) => {
      client.setQueryData(changeQuery(change.id).queryKey, (now) => now && { ...now, ...decided });
      onDecided();
    },
    onError: onStale,
  });
  const start = (doing: 'approve' | 'reject') => {
    if (decide.isPending) return;
    if (doing === 'reject' && !text) return setMissing(true);
    setMissing(false);
    decide.mutate({ doing, digest: approval.digest, comment: text });
  };
  const why = !approve ? ((code && Object.hasOwn(WHY_NOT, code) ? WHY_NOT[code] : message) ?? 'You may not approve this change.') : undefined;
  const tooLong = text.length > MAX_COMMENT ? `At most ${MAX_COMMENT} characters` : undefined;
  return (
    <div className="space-y-3">
      {why && <p className="text-13 text-muted-foreground [overflow-wrap:anywhere]">{why}</p>}
      {(approve || reject) && (
        <>
          <FormField label="Comment" error={tooLong ?? (missing && !text ? 'Say why you reject it' : undefined)} hint={approve ? 'Needed to reject. Everybody who can see the change can read it.' : 'Everybody who can see the change can read it.'}>
            {(props) => <Textarea {...props} value={comment} onChange={(e) => setComment(e.target.value)} className="min-h-14 max-w-2xl" />}
          </FormField>
          <div className="flex flex-wrap gap-2">
            {approve && (
              <Button disabled={decide.isPending || decide.isSuccess || !!tooLong} onClick={() => start('approve')}>
                <Check /> {decide.isPending && decide.variables.doing === 'approve' ? 'Approving…' : 'Approve these values'}
              </Button>
            )}
            {reject && (
              <Button variant="outline" disabled={decide.isPending || decide.isSuccess || !!tooLong} onClick={() => start('reject')}>
                <X /> {decide.isPending && decide.variables.doing === 'reject' ? 'Rejecting…' : 'Reject'}
              </Button>
            )}
          </div>
          {approve && <p className="text-xs text-muted-foreground">Sartor applies exactly these values once, in the way shown here. Anything else needs another approval.</p>}
        </>
      )}
      {decide.error && (
        <p role="alert" className="text-13 text-bad [overflow-wrap:anywhere]">
          {decisionProblem(decide.error, decide.variables.doing)}
        </p>
      )}
    </div>
  );
}

/** What is approved, where it goes, who asked, and the decision or the buttons for it. */
export function ApprovalPanel({ change, approval, total, outdated, checking, onNewest, onStale }: { change: Change; approval: Approval; /** What it changes for all pods. */ total?: string; /** The server has something else by now, or nothing. */ outdated: boolean; /** Not compared with the server yet. */ checking?: boolean; onNewest: () => void; onStale: () => void }) {
  const client = useQueryClient();
  const { signIn } = useServer();
  const { label, tone, hint } = approvalState(approval.state);
  const pending = approval.state === 'pending';
  const refreshLists = () => {
    for (const key of ['change', 'changes-all', 'pending-approvals', 'changes-waiting', 'changes', 'audit-events']) client.invalidateQueries({ queryKey: ['v2', key] });
    client.invalidateQueries({ queryKey: ['v2', 'nav-count', 'changes'] });
    client.invalidateQueries({ queryKey: ['attention', 'approvals-waiting'] });
  };
  return (
    <Panel id="approval" title="Approval" note={<Pill tone={tone}>{label}</Pill>}>
      <div className="space-y-5">
        {hint && <p className="text-muted-foreground">{hint}</p>}
        {total && <p className="text-13 text-muted-foreground">In total, rounded: {total}</p>}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <ExactValues change={change} />
          <Facts approval={approval} />
        </div>
        {pending && (
          <div className="border-t border-border pt-4">
            {outdated && (
              <div role="alert" className="mb-3 space-y-2 rounded-md border border-warn/30 bg-warn/10 px-3 py-2 text-13 text-warn">
                <p>This changed after the page loaded it. The values here are the old ones and can&apos;t be approved any more.</p>
                <Button variant="outline" size="sm" onClick={onNewest}>
                  Show it as it is now
                </Button>
              </div>
            )}
            {approval.requesterUnknown && (
              <p role="status" className="mb-3 flex items-start gap-2 rounded-md border border-warn/30 bg-warn/10 px-3 py-2 text-13 text-warn">
                <AlertTriangle aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
                Somebody asked for this change with an API key or another credential whose person Sartor doesn&apos;t know. It could be you, and nothing keeps you from approving it.
              </p>
            )}
            {!signIn && <p className="text-13 text-muted-foreground">Nobody can sign in to this server, so nobody can decide.</p>}
            <fieldset disabled={outdated || checking} className="min-w-0">
              <Decide
                change={change}
                approval={approval}
                onDecided={refreshLists}
                onStale={() => {
                  onStale();
                  refreshLists();
                }}
              />
            </fieldset>
          </div>
        )}
      </div>
    </Panel>
  );
}
