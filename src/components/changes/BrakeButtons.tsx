import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CirclePause, CirclePlay, OctagonX } from 'lucide-react';
import { errorMessage } from '@/components/detail/usageQueries';
import { FormField } from '@/components/FormField';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { mayResumeChanges, mayStopChanges } from '@/lib/access';
import { useServer } from '@/lib/server';
import { apiV2 } from '@/lib/v2/api';
import { MAX_REASON } from './UndoButton';
import { useApplyingRefresh } from './useApplyingRefresh';

type Action = 'pause' | 'stop' | 'resume';

const ACTIONS: Record<Action, { title: string; text: string; warning?: string; button: string; busy: string }> = {
  pause: { title: 'Pause the changes', text: 'No pod is changed until an admin lets it go on. New pods still get the values of earlier changes.', button: 'Pause', busy: 'Pausing…' },
  stop: {
    title: 'Stop the changes',
    text: 'No pod is changed, and new pods start with the values of their workload again, until an admin lets it go on. Running pods keep what they have.',
    warning: 'New pods then start with the old values. If a change raised the memory of a workload that ran out of it, that can happen again. To take back a single change, undo it instead.',
    button: 'Stop',
    busy: 'Stopping…',
  },
  resume: { title: 'Let the changes go on', text: 'The agent goes on where it was, and new pods get the values of the changes again.', button: 'Go on', busy: 'Asking the agent…' },
};

interface Props {
  cluster: string;
  /** None for the whole cluster. */
  namespace?: string;
  /** What applies here now, also from the whole cluster. */
  level?: 'pause' | 'stop';
  /** Whether there is something here that an admin can end. */
  resumable: boolean;
}

/** Pauses or stops the changes in a namespace or cluster, or lets them go on. */
export function BrakeButtons({ cluster, namespace, level, resumable }: Props) {
  const { info } = useServer();
  const client = useQueryClient();
  const refresh = useApplyingRefresh();
  const [action, setAction] = useState<Action>();
  const [reason, setReason] = useState('');
  const text = reason.trim();
  const tooLong = text.length > MAX_REASON;
  const place = { cluster, namespace };
  const where = namespace ? `in ${namespace}, ${cluster}` : `in all of ${cluster}`;
  const send = useMutation({
    mutationFn: (doing: Action) => (doing === 'resume' ? apiV2.endBrake(cluster, namespace) : apiV2.setBrake(cluster, namespace, { level: doing, ...(text && { reason: text }) })),
    onSuccess: (now) => {
      client.setQueryData(['v2', 'applying', cluster], now);
      setAction(undefined);
      return refresh(cluster);
    },
  });
  const start = (doing: Action) => {
    send.reset();
    setReason('');
    setAction(doing);
  };
  const mayStop = mayStopChanges(info, place);
  const mayResume = resumable && mayResumeChanges(info, place);
  if (!mayStop && !mayResume) return null;
  const about = action && ACTIONS[action];
  return (
    <div className="flex flex-wrap gap-2">
      {mayResume && (
        <Button variant="outline" size="sm" aria-label={`Go on ${where}`} onClick={() => start('resume')}>
          <CirclePlay /> Go on
        </Button>
      )}
      {mayStop && !level && (
        <Button variant="outline" size="sm" aria-label={`Pause ${where}`} onClick={() => start('pause')}>
          <CirclePause /> Pause
        </Button>
      )}
      {mayStop && level !== 'stop' && (
        <Button variant="outline" size="sm" aria-label={`Stop ${where}`} onClick={() => start('stop')}>
          <OctagonX /> Stop
        </Button>
      )}
      <Dialog open={!!about} onOpenChange={(open) => !open && setAction(undefined)}>
        {about && action && (
          <DialogContent>
            <DialogTitle>
              {about.title} {where}?
            </DialogTitle>
            <DialogDescription>{about.text}</DialogDescription>
            {about.warning && <p className="border-l-2 border-warn pl-3">{about.warning}</p>}
            {action !== 'resume' && (
              <FormField label="Why" hint="Shown to everybody who can see the cluster" error={tooLong ? `At most ${MAX_REASON} characters` : undefined}>
                {(props) => <Textarea {...props} value={reason} onChange={(e) => setReason(e.target.value)} className="min-h-14" />}
              </FormField>
            )}
            {send.error && (
              <p role="alert" className="text-bad [overflow-wrap:anywhere]">
                That didn&apos;t work: {errorMessage(send.error)}
              </p>
            )}
            <DialogFooter>
              <Button variant="ghost" onClick={() => setAction(undefined)}>
                Cancel
              </Button>
              <Button variant={action === 'stop' ? 'destructive' : 'default'} disabled={send.isPending || tooLong} onClick={() => send.mutate(action)}>
                {send.isPending ? about.busy : about.button}
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
