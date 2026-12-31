import { AlertTriangle } from 'lucide-react';
import { Link } from 'react-router';
import { autoscalerName, blockerNodesPath, blockerTitle, effectOf, objectText, reasonText, savingText, shortList, togetherText, workloadsText, type Blocker } from '@/lib/consolidation';
import { formatCount, pluralCount } from '@/lib/format';
import { Pill } from '../ops';

/** What it is, which object to change, and whose pods it holds. */
export function BlockerWhat({ blocker: b, cluster, hidden }: { blocker: Blocker; cluster?: boolean; /** The search found a workload that isn't listed. */ hidden?: boolean }) {
  const effect = effectOf(b.effect);
  const workloads = workloadsText(b);
  const small = 'mt-0.5 text-xs text-subtle';
  return (
    <div className="min-w-[15rem] [overflow-wrap:anywhere]">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-medium text-foreground">{blockerTitle(b.code)}</span>
        {b.effect !== 'blocks' && (
          <Pill tone={effect.tone} title={effect.hint}>
            {effect.label}
          </Pill>
        )}
      </div>
      <div className="mt-0.5 font-mono text-xs text-foreground">{objectText(b.object)}</div>
      {!!b.related?.length && <div className={small}>Also {b.related.map(objectText).join(', ')}</div>}
      <p className="mt-1 text-muted-foreground">{b.message}</p>
      {workloads && (
        <p className={small} title={b.workloads?.map(objectText).join('\n')}>
          Holds pods of {workloads}
        </p>
      )}
      {hidden && <p className={small}>The search matches one of the {formatCount(b.workloadCount)} workloads that aren’t all listed.</p>}
      <p className={small}>
        {cluster && `${b.cluster} · `}
        {autoscalerName(b.autoscaler)}
        {' · '}
        {b.resolvedAt ? `gone since ${new Date(b.resolvedAt).toLocaleDateString()}, first seen ${new Date(b.since).toLocaleDateString()}` : `since ${new Date(b.since).toLocaleDateString()}`}
      </p>
    </div>
  );
}

export function BlockerHolds({ blocker: b }: { blocker: Blocker }) {
  const nodes = pluralCount(b.nodes, 'node');
  return (
    <div className="whitespace-nowrap">
      {b.resolvedAt || b.nodes === 0 ? (
        nodes
      ) : (
        <Link to={blockerNodesPath(b)} className="text-primary hover:underline">
          {nodes}
        </Link>
      )}
      {b.pods > 0 && <div className="text-xs text-subtle">{pluralCount(b.pods, 'pod')}</div>}
    </div>
  );
}

export function BlockerFix({ fix, effect }: Pick<Blocker, 'fix' | 'effect'>) {
  if (!fix) return <span className="text-subtle">{effect === 'temporary' ? 'Goes by itself' : 'No fix known'}</span>;
  return (
    <div className="min-w-[13rem] [overflow-wrap:anywhere]">
      <p>{fix.text}</p>
      {fix.warning && (
        <p className="mt-1 flex items-start gap-1.5 text-xs text-warn">
          <AlertTriangle aria-hidden className="mt-0.5 h-3 w-3 shrink-0" />
          <span>{fix.warning}</span>
        </p>
      )}
    </div>
  );
}

/** What fixing only this blocker saves, or why nothing. */
export function BlockerSaving({ blocker: b }: { blocker: Blocker }) {
  const alone = savingText(b.alone, b.currency);
  const together = togetherText(b);
  const others = b.otherBlockers ?? [];
  return (
    <div className="min-w-[11rem] max-w-[17rem] [overflow-wrap:anywhere]">
      {alone ? (
        <>
          {alone.amount && <div className="font-mono font-medium tabular-nums text-good">{alone.amount}</div>}
          <div className={alone.amount ? 'text-xs text-subtle' : 'text-muted-foreground'}>{alone.nodes}</div>
        </>
      ) : (
        <span className="text-muted-foreground" title={others.map((o) => `${blockerTitle(o.code)}: ${objectText(o.object)}`).join('\n') || undefined}>
          {others.length > 0 ? `Nothing alone, only together with ${shortList(others.map((o) => objectText(o.object)), b.otherBlockerCount ?? 0, 2)}` : reasonText(b.reason)}
        </span>
      )}
      {together && <p className="mt-1 text-xs text-subtle">{together}</p>}
    </div>
  );
}
