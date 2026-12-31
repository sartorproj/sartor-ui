import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { ChevronRight, Search } from 'lucide-react';
import { Link } from 'react-router';
import { Scroller } from '@/components/Scroller';
import { containerSizes, DISCOVERY_VIEWS, filterRows, type DiscoveryRow, type DiscoveryView } from '@/lib/discovery';
import { changeTone, DASH, formatAmount, formatChangePercent, formatCount, TONE_TEXT, type Tone } from '@/lib/format';
import { formatMoney } from '@/lib/pricing';
import { replicasOrTime } from '@/lib/runningTime';
import { oomValue, throttlingValue, type SignalValue } from '@/lib/provisioning';
import { cn } from '@/lib/utils';
import { Section, Segmented } from '../detail/primitives';
import { Eyebrow, Pill } from '../ops';
import { RunningTimeNote } from '../RunningTimeNote';
import { Sizing } from '../TailoringSizing';
import { Button } from '../ui/button';
import { Input } from '../ui/input';

const PAGE = 50;

const NOT_COUNTED = { all: 'not counted', decreases: 'decreases not counted' };

/** Green for a counted decrease, amber for an increase, plain for what the totals leave out. */
const savingTone = (saved: number, row: DiscoveryRow): Tone => (saved > 0 && row.notCounted ? 'neutral' : changeTone(-saved));

function Requested({ row, requested, saved }: { row: DiscoveryRow; requested: number; saved: number }) {
  const change = requested > 0 ? (-saved / requested) * 100 : null;
  return (
    <td className="whitespace-nowrap px-3 py-2 text-right align-top font-mono tabular-nums">
      <div>
        <span className="text-subtle">{formatAmount(requested)} → </span>
        {formatAmount(requested - saved)}
      </div>
      <div className={cn('text-[11px]', TONE_TEXT[savingTone(saved, row)])}>{formatChangePercent(change)}</div>
    </td>
  );
}

function Block({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn('min-w-0', className)}>
      <h3>
        <Eyebrow className="mb-1.5">{title}</Eyebrow>
      </h3>
      {children}
    </div>
  );
}

function Signal({ label, value }: { label: string; value: SignalValue }) {
  return (
    <span className="whitespace-nowrap">
      {label} <span className={cn('font-mono', value.tone === 'neutral' ? 'text-foreground' : TONE_TEXT[value.tone])}>{value.text}</span>
    </span>
  );
}

function Details({ row }: { row: DiscoveryRow }) {
  const { workload, signals, confidence } = row;
  const notes = [workload.message, ...workload.notes].filter(Boolean);
  return (
    <div className="grid gap-x-8 gap-y-4 px-4 py-3 text-[12.5px] lg:grid-cols-2">
      <Block title="Per pod" className="space-y-3">
        {containerSizes(workload).map((c, i) => (
          <div key={c.name || i}>
            <div className="font-mono text-foreground [overflow-wrap:anywhere]">{c.name || '(unnamed)'}</div>
            <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5">
              {c.values.map((v) => (
                <Fragment key={v.field}>
                  <dt className="text-subtle">{v.label}</dt>
                  <dd className="font-mono tabular-nums">
                    <span className="text-subtle">{v.current} → </span>
                    {v.recommended}
                  </dd>
                </Fragment>
              ))}
            </dl>
          </div>
        ))}
      </Block>
      <div className="min-w-0 space-y-4">
        <Block title="OOM kills and throttling">
          <ul className="space-y-1 text-subtle">
            {signals.map((s, i) => (
              <li key={s.name || i} className="flex flex-wrap gap-x-4">
                <span className="font-mono text-foreground [overflow-wrap:anywhere]">{s.name || '(unnamed)'}</span>
                <Signal label="OOM kills" value={oomValue(s)} />
                <Signal label="Throttling" value={throttlingValue(s)} />
              </li>
            ))}
          </ul>
        </Block>
        {confidence && (
          <Block title={`Confidence ${confidence.score} of 100`}>
            {row.notCounted && (
              <p className="mb-1 text-warn">
                {row.notCounted === 'all' ? 'This saving is' : 'What gets smaller is'} not part of the net savings, because Sartor does not lower requests automatically while the confidence is low.
              </p>
            )}
            {confidence.reasons.length === 0 ? (
              <p className="text-subtle">Nothing lowered the score.</p>
            ) : (
              <ul className="space-y-1 text-muted-foreground">
                {confidence.reasons.map((r, i) => (
                  <li key={i} className="[overflow-wrap:anywhere]">
                    {r.title && <span className="font-medium text-foreground">{r.title}</span>}
                    {r.impact !== undefined && <span className="font-mono text-subtle"> −{r.impact}</span>}
                    {r.message && ` ${r.message}`}
                  </li>
                ))}
              </ul>
            )}
          </Block>
        )}
        {notes.length > 0 && (
          <Block title="Notes">
            <ul className="space-y-1 text-muted-foreground">
              {notes.map((n, i) => (
                <li key={i} className="[overflow-wrap:anywhere]">
                  {n}
                </li>
              ))}
            </ul>
          </Block>
        )}
      </div>
    </div>
  );
}

function Row({ row, open, onToggle, priced, currency, linked, showCluster, span }: { row: DiscoveryRow; open: boolean; onToggle: () => void; priced: boolean; currency?: string; linked: boolean; showCluster?: boolean; span: number }) {
  const { workload: w, confidence } = row;
  const replicas = replicasOrTime(w);
  const td = 'px-3 py-2 align-top';
  return (
    <>
      <tr className={cn('border-b border-border/60 hover:bg-muted/50', open && 'bg-muted/40')}>
        <td className={td}>
          <div className="flex items-start gap-1.5">
            <button
              type="button"
              aria-expanded={open}
              aria-label={`${open ? 'Hide' : 'Show'} details of ${w.namespace}/${w.name}`}
              onClick={onToggle}
              className="grid h-5 w-5 shrink-0 place-items-center rounded text-subtle hover:bg-accent hover:text-foreground"
            >
              <ChevronRight className={cn('h-3.5 w-3.5 transition-transform', open && 'rotate-90')} />
            </button>
            <div className="min-w-0">
              <div className="max-w-[18rem] truncate font-medium" title={w.name}>
                {w.name || DASH}
              </div>
              <div className="max-w-[18rem] truncate text-xs text-subtle" title={`${w.namespace} · ${w.kind}`}>
                {w.namespace || DASH} · {w.kind || DASH}
              </div>
            </div>
          </div>
        </td>
        {showCluster && (
          <td className={cn(td, 'whitespace-nowrap font-mono text-xs text-muted-foreground')}>
            <span className="block max-w-[12rem] truncate" title={row.cluster}>
              {row.cluster}
            </span>
          </td>
        )}
        <td className={cn(td, 'whitespace-nowrap text-right font-mono tabular-nums')} title={replicas.title}>
          {replicas.text}
        </td>
        <td className={td}>
          <Sizing summary={row.sizing} />
        </td>
        <td className={cn(td, 'whitespace-nowrap')}>
          {confidence ? (
            <Pill tone={confidence.tone}>
              {confidence.label} <span className="font-mono tabular-nums">{confidence.score}</span>
            </Pill>
          ) : (
            <span className="text-subtle">{DASH}</span>
          )}
          {row.notCounted && <div className="mt-1 text-[11px] text-warn">{NOT_COUNTED[row.notCounted]}</div>}
        </td>
        <Requested row={row} requested={w.requestedCpuCores} saved={w.cpuCores} />
        <Requested row={row} requested={w.requestedMemoryGiB} saved={w.memoryGiB} />
        {priced && (
          <td className={cn(td, 'whitespace-nowrap text-right font-mono tabular-nums', w.cost && TONE_TEXT[savingTone(w.cost.netPerMonth, row)])}>
            {w.cost ? formatMoney(w.cost.netPerMonth, currency) : DASH}
          </td>
        )}
        {linked && (
          <td className={cn(td, 'whitespace-nowrap')}>
            {row.tailoring ? (
              <Link to={row.tailoring} className="text-primary hover:underline">
                Open
              </Link>
            ) : (
              <span className="text-subtle" title="No Tailoring in this namespace targets the workload">
                None
              </span>
            )}
          </td>
        )}
      </tr>
      {open && (
        <tr className="border-b border-border bg-muted/20">
          <td colSpan={span} className="p-0">
            <Details row={row} />
          </td>
        </tr>
      )}
    </>
  );
}

/** Every analyzed workload, largest saving first; a row opens to its containers, signals, confidence and notes. */
export function DiscoveryWorkloads({ rows, priced, currency, linked, showCluster }: { rows: DiscoveryRow[]; priced: boolean; currency?: string; /** The Tailorings are known, so a workload can be said to have none. */ linked: boolean; showCluster?: boolean }) {
  const [view, setView] = useState<DiscoveryView>('all');
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const views = useMemo(
    () =>
      DISCOVERY_VIEWS.filter((v) => v.value !== 'untailored' || linked)
        .map((v) => ({ value: v.value, count: rows.filter(v.matches).length, label: v.label }))
        .filter((v) => v.value === 'all' || v.count > 0)
        .map((v) => ({ value: v.value, label: `${v.label} ${formatCount(v.count)}` })),
    [rows, linked],
  );
  // A view can empty out with the next report while it is selected.
  const selected = views.some((v) => v.value === view) ? view : 'all';
  const matching = useMemo(() => filterRows(rows, selected, search), [rows, selected, search]);
  const rest = matching.length - limit;
  const span = 6 + Number(priced) + Number(linked) + Number(showCluster);
  const th = 'h-8 whitespace-nowrap px-3 text-left font-semibold';
  const toggle = (key: string) =>
    setOpen((before) => {
      const next = new Set(before);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  return (
    <Section
      id="discovery-workloads"
      title="Workloads"
      description="Requests are totals over all replicas. The largest saving comes first."
      bodyClassName="p-0"
      actions={
        <>
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-subtle" />
            <Input aria-label="Search workloads" placeholder="Search workloads..." value={search} onChange={(e) => setSearch(e.target.value)} className="h-7 w-56 pl-8 text-xs" />
          </div>
          {views.length > 1 && (
            <Scroller className="max-w-full">
              <Segmented label="Which workloads" options={views} value={selected} onChange={setView} />
            </Scroller>
          )}
        </>
      }
    >
      <Scroller>
        <table className="w-full min-w-[60rem] text-[13px]">
          <thead>
            <tr className="border-b border-border bg-panel text-[10.5px] uppercase tracking-wider text-subtle">
              <th className={cn(th, 'w-full')}>Workload</th>
              {showCluster && <th className={th}>Cluster</th>}
              <th className={cn(th, 'text-right')}>Replicas</th>
              <th className={th}>Sizing</th>
              <th className={th}>Confidence</th>
              <th className={cn(th, 'text-right')}>CPU cores</th>
              <th className={cn(th, 'text-right')}>Memory GiB</th>
              {priced && <th className={cn(th, 'text-right')}>Saved / month</th>}
              {linked && <th className={th}>Tailoring</th>}
            </tr>
          </thead>
          <tbody>
            {matching.slice(0, limit).map((row) => (
              <Row key={row.key} row={row} open={open.has(row.key)} onToggle={() => toggle(row.key)} priced={priced} currency={currency} linked={linked} showCluster={showCluster} span={span} />
            ))}
            {matching.length === 0 && (
              <tr>
                <td colSpan={span} className="px-3 py-8 text-center text-subtle">
                  {rows.length === 0 ? 'The scan analyzed no workloads.' : 'No workload matches.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Scroller>
      <RunningTimeNote rows={matching.slice(0, limit).map((r) => r.workload)} className="border-t border-border px-5 py-2.5 text-xs text-subtle" />
      {rest > 0 && (
        <Button variant="ghost" size="sm" className="m-2" onClick={() => setLimit((n) => n + PAGE)}>
          Show {formatCount(Math.min(rest, PAGE))} more of {formatCount(rest)}
        </Button>
      )}
    </Section>
  );
}
