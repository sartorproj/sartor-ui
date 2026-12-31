import { age, autoscalerName, pricesText, savingText, totalsByCurrency, type ClusterNodes } from '@/lib/consolidation';
import { formatCount, pluralCount } from '@/lib/format';
import { StatStrip, StatTile } from '../ops';

const MAX_TILES = 4;

/** What could go if every blocker was fixed. Each node counts once, unlike in the rows below. */
export function NodeTotals({ items, now }: { items: ClusterNodes[]; now: number }) {
  const reports = items.flatMap(({ report }) => report ?? []);
  if (reports.length === 0) return null;
  const totals = totalsByCurrency(items);
  const sum = (of: (t: (typeof reports)[number]['totals']) => number) => reports.reduce((n, r) => n + of(r.totals), 0);
  const oldest = reports.reduce((a, b) => (Date.parse(b.collectedAt) < Date.parse(a.collectedAt) ? b : a));
  const autoscalers = [...new Set(reports.flatMap((r) => r.autoscalers.map((a) => `${autoscalerName(a.name)}${a.managed ? ' (managed)' : ''}`)))];
  const prices = [...new Set(reports.filter((r) => r.autoscalers.length > 0).map((r) => pricesText(r.pricing)))];
  return (
    <div className="space-y-2">
      <StatStrip className="overflow-hidden rounded-lg border">
        {totals.slice(0, MAX_TILES).map((t) => {
          const saving = savingText(t, t.currency);
          return (
            <StatTile
              key={t.key}
              label={totals.length > 1 ? `If all is fixed, ${t.clusters.length === 1 ? t.clusters[0] : pluralCount(t.clusters.length, 'cluster')}` : 'If all is fixed'}
              value={saving?.amount ?? (saving ? 'No price' : t.notSure > 0 ? 'Not known' : 'Nothing')}
              detail={[saving?.nodes ?? (t.notSure > 0 ? undefined : 'no node could go'), t.notSure > 0 && `${pluralCount(t.notSure, 'node')} can’t be judged`].filter(Boolean).join(', ')}
              title={totals.length > 1 ? t.clusters.join(', ') : undefined}
            />
          );
        })}
        <StatTile label="Nodes with a blocker" value={formatCount(sum((t) => t.blocked))} detail={`of ${formatCount(sum((t) => t.nodes))}`} />
        <StatTile label="Autoscaler" value={<span className="font-sans text-base">{autoscalers.join(', ') || 'None'}</span>} title={autoscalers.join(', ')} detail={`${reports.length > 1 ? 'oldest report' : 'read'} ${age(oldest.collectedAt, now) ?? 'at an unknown time'}`} />
      </StatStrip>
      {totals.length > MAX_TILES && <p className="text-xs text-subtle">And {formatCount(totals.length - MAX_TILES)} more currencies or clusters. Pick a cluster to see its total.</p>}
      {totals.length > 0 && (
        <p className="text-xs text-subtle [overflow-wrap:anywhere]">
          {totals.some((t) => t.nodes > 0) && 'The amount is what goes once the nodes are removed. Each node counts once, so this isn’t the sum of the rows. It can be about the same nodes as the savings for CPU, memory and GPUs, so don’t add it to them. '}
          {prices.join('. ')}
          {prices.length > 0 && '.'}
        </p>
      )}
    </div>
  );
}
