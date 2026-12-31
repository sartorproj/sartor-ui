import { useMutation } from '@tanstack/react-query';
import { GitPullRequest } from 'lucide-react';
import { useNavigate } from 'react-router';
import { errorMessage } from '@/components/detail/usageQueries';
import { Pill } from '@/components/ops';
import { Panel } from '@/components/Page';
import { State } from '@/components/State';
import { Button } from '@/components/ui/button';
import { mayOverride, mayStopChanges } from '@/lib/access';
import { differsFromGit, isHeldUp, isUndoable, liveText, stageOf } from '@/lib/applying';
import { actorText } from '@/lib/changePhase';
import { useServer } from '@/lib/server';
import { apiV2 } from '@/lib/v2/api';
import type { Schemas } from '@/lib/v2/client';
import { sentence } from '@/lib/words';
import { Notices } from './Notices';
import { UndoButton } from './UndoButton';
import { useApplyingRefresh } from './useApplyingRefresh';

const when = (time: string) => new Date(time).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

function Undo({ undo, over }: { undo: Schemas['ChangeUndo']; over: boolean }) {
  return (
    <div className="[overflow-wrap:anywhere]">
      <p>
        <span className="font-medium">
          {undo.onlyMore ? 'Sartor' : actorText(undo.requestedBy)} {over ? 'undid it' : 'undoes it'}, asked on {when(undo.requestedAt)}.
        </span>{' '}
        {sentence(undo.message)}
        {undo.onlyMore && ' Running pods only get CPU and memory back, and don\'t lose any.'}
      </p>
      {undo.error ? (
        <p className="mt-1 text-bad">The agent didn&apos;t do it: {sentence(undo.error)}</p>
      ) : (
        !undo.sentAt && !over && <p className="mt-1 text-warn">The agent wasn&apos;t told yet. It is told as soon as it is connected.</p>
      )}
    </div>
  );
}

/** Git still says something else, and what helps: a pull request with what new pods have now. */
function DiffersFromGit({ change }: { change: Schemas['Change'] }) {
  const { info } = useServer();
  const navigate = useNavigate();
  const refresh = useApplyingRefresh();
  const write = useMutation({
    mutationFn: () => apiV2.openPullRequest(change.id),
    onSuccess: async (made) => {
      await refresh(made.workload.cluster);
      navigate(`/changes/${encodeURIComponent(made.id)}`);
    },
  });
  return (
    <Panel flush>
      <State
        kind="partial"
        title="The cluster differs from Git"
        action={
          mayOverride(info, change.workload) && (
            <Button variant="outline" disabled={write.isPending} onClick={() => write.mutate()}>
              <GitPullRequest /> {write.isPending ? 'Writing to Git…' : 'Open a pull request'}
            </Button>
          )
        }
      >
        The agent gives the values to the pods. The workload itself and its file still have the old ones, and Argo CD or Flux don&apos;t show the difference. A pull request writes the values to Git.
        {write.error && (
          <p role="alert" className="mt-2 text-bad">
            There is no pull request: {errorMessage(write.error)}
          </p>
        )}
      </State>
    </Panel>
  );
}

/** How far the agent is with a change, and what can be done about it. */
export function AppliedPanel({ change }: { change: Schemas['Change'] }) {
  const { info } = useServer();
  const { applied, workload } = change;
  if (!applied) return null;
  const { label, tone, hint } = stageOf(applied.phase);
  const held = isHeldUp(applied);
  const live = liveText(applied);
  const over = applied.phase === 'Undone';
  const undoable = isUndoable(change) && mayStopChanges(info, workload);
  return (
    <>
      <Panel title="In the cluster" note={applied.since && `since ${when(applied.since)}`}>
        <div className="grid gap-4">
          <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
            <div className="min-w-0 max-w-[70ch]">
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <Pill tone={tone}>{label}</Pill>
                {held && <Pill tone="warn">Held up</Pill>}
                {live && <span className="font-medium">{live}</span>}
              </p>
              {hint && !held && <p className="mt-2 text-muted-foreground">{hint}</p>}
              {held && (
                <p className="mt-2 text-warn">
                  An annotation turns Sartor off here, so no other running pod is changed. Those that have the values keep them, and new pods still get them.{undoable && ' Undo the change to give them the values of the workload again.'}
                </p>
              )}
              {applied.message && <p className="mt-1 text-muted-foreground [overflow-wrap:anywhere]">The agent says: {sentence(applied.message)}</p>}
            </div>
            {undoable && <UndoButton change={change.id} workload={`${workload.namespace}/${workload.name}`} />}
          </div>
          {applied.undo && <Undo undo={applied.undo} over={over} />}
          {!!applied.notices?.length && <Notices notices={applied.notices} />}
        </div>
      </Panel>
      {differsFromGit(change) && <DiffersFromGit change={change} />}
    </>
  );
}
