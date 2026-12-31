import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { GitPullRequest } from 'lucide-react';
import { Link } from 'react-router';
import { errorMessage } from '@/components/detail/usageQueries';
import { useFeature } from '@/components/FeatureState';
import { Pill } from '@/components/ops';
import { Facts, Panel, ValueChange, type Fact } from '@/components/Page';
import { Loading, State } from '@/components/State';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { costText, fixReason, fixValues, knowsFixes } from '@/lib/alerts';
import { targetText } from '@/lib/recorded';
import { mayFix } from '@/lib/rights';
import { useServer } from '@/lib/server';
import { apiV2 } from '@/lib/v2/api';
import { isProblem, type Schemas } from '@/lib/v2/client';

type Fix = Schemas['AlertFix'];

const changePath = (id: string) => `/changes/${encodeURIComponent(id)}`;

function Values({ fix }: { fix: Fix }) {
  const values = fixValues(fix);
  const several = new Set(values.map((v) => v.container)).size > 1;
  const facts: Fact[] = [
    ...values.map((v) => ({ label: several ? `${v.container}: ${v.label}` : v.label, value: <ValueChange from={v.from} to={v.to} /> })),
    ...(fix.costPerMonth ? [{ label: 'Cost', value: costText(fix.costPerMonth) }] : []),
    ...(fix.target ? [{ label: 'File', value: <span className="font-mono text-13 font-normal">{targetText(fix.target)}</span> }] : []),
  ];
  return facts.length > 0 ? <Facts layout="rows" facts={facts} /> : null;
}

function OpenPullRequest({ alert, fix }: { alert: Schemas['AlertDetail']; fix: Fix }) {
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const { mutate, data, error, isPending, reset } = useMutation({
    mutationFn: (version: string) => apiV2.proposeAlertFix(alert.id, version),
    onSettled: () => client.invalidateQueries({ queryKey: ['v2', 'alert', alert.id] }),
    onSuccess: () => setOpen(false),
    onError: (e) => {
      if (isProblem(e, 'fix_changed') || isProblem(e, 'fix_not_possible')) setOpen(false);
    },
  });
  if (data) {
    return (
      <p role="status" className="px-4 pb-4">
        The change is on its way. <Link to={changePath(data.id)} className="font-medium text-primary hover:underline">See what becomes of it</Link>
      </p>
    );
  }
  const changed = isProblem(error, 'fix_changed');
  const gone = isProblem(error, 'fix_not_possible');
  return (
    <div className="grid gap-3 px-4 pb-4 pt-3">
      {(changed || gone) && (
        <p role="alert" className="rounded-md border border-warn/30 bg-warn/10 p-3">
          {changed ? 'The proposal changed after you opened this page, and nothing was sent. Look at the new values first.' : 'This fix is not possible any more, and nothing was sent.'}
        </p>
      )}
      <Dialog open={open} onOpenChange={(next) => { setOpen(next); if (next) reset(); }}>
        <DialogTrigger asChild>
          <Button className="w-full">
            <GitPullRequest aria-hidden />
            Open pull request
          </Button>
        </DialogTrigger>
        <DialogContent>
          <DialogTitle>Open a pull request with these values?</DialogTitle>
          <DialogDescription>Nothing changes in the cluster until somebody merges it. Policies count as for every other change.</DialogDescription>
          <div className="-mx-4"><Values fix={fix} /></div>
          {!!error && !changed && !gone && <p role="alert" className="text-bad [overflow-wrap:anywhere]">Nothing was sent: {errorMessage(error)}</p>}
          <DialogFooter>
            <DialogClose asChild><Button variant="outline">Cancel</Button></DialogClose>
            <Button disabled={isPending} onClick={() => mutate(fix.version!)}>{isPending ? 'Opening…' : 'Open pull request'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** What would help, to read before it goes to Git. Left out when the server can't work out fixes. */
export function FixPanel({ alert, className }: { alert: Schemas['AlertDetail']; className?: string }) {
  const { info } = useServer();
  const enabled = useFeature('alertFixes');
  const fix = alert.proposedFix;
  if (!enabled || !knowsFixes(fix)) return null;
  const reason = fixReason(fix);
  const allowed = mayFix(info, alert.workload);
  return (
    <Panel title="Proposed fix" note={fix.state === 'blocked' && <Pill tone="warn">Blocked</Pill>} flush className={className}>
      {fix.state === 'pending' && <><p className="px-4 text-muted-foreground">Being worked out…</p><Loading what="the proposed fix" rows={3} /></>}
      {fix.state === 'notPossible' && <State kind="empty" title="Other requests or limits would not help">{reason}</State>}
      {fix.state === 'blocked' && <State kind="partial" title="Sartor knows what would help, but can't send it">{reason}</State>}
      {(fix.state === 'ready' || fix.state === 'alreadyOpen') && reason && <p className="px-4 pb-3 [overflow-wrap:anywhere]">{reason}</p>}
      {fix.state !== 'pending' && fix.state !== 'notPossible' && <Values fix={fix} />}
      {fix.state === 'alreadyOpen' && (
        <p className="border-t border-border px-4 py-3">
          There is a pull request with these values already.{' '}
          {fix.change && <Link to={changePath(fix.change)} className="font-medium text-primary hover:underline">Open the change</Link>}
        </p>
      )}
      {fix.state === 'ready' && fix.version && allowed && <OpenPullRequest alert={alert} fix={fix} />}
      {fix.state === 'ready' && !allowed && <p className="border-t border-border px-4 py-3 text-13 text-muted-foreground">Opening the pull request needs the role operator for this workload.</p>}
    </Panel>
  );
}
