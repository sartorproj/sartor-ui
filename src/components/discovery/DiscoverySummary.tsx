import type { ReactNode } from 'react';
import type { DiscoveryReport } from '@/lib/api';
import { usageText } from '@/lib/discovery';
import { changeTone, formatAmount, formatChangePercent, formatCompactAmount, formatCount, pluralCount, TONE_TEXT } from '@/lib/format';
import { formatMoney } from '@/lib/pricing';
import { StatStrip, StatTile } from '../ops';
import { PricingNote } from '../PricingNote';

function Requests({ label, unit, requested, saved }: { label: string; unit: string; requested: number; saved: number }) {
  const change = requested > 0 ? (-saved / requested) * 100 : null;
  return (
    <StatTile
      label={label}
      title="Requests of the analyzed workloads, times the replicas, now and with the counted changes"
      value={`${formatCompactAmount(requested)} → ${formatCompactAmount(requested - saved)}`}
      detail={
        <>
          {unit} · <span className={TONE_TEXT[changeTone(change)]}>{formatChangePercent(change)}</span>
        </>
      }
    />
  );
}

/** Tile details are cut off at one line; these are too important for that. */
const Wrapped = ({ children }: { children: ReactNode }) => <span className="whitespace-normal">{children}</span>;

/** The totals of the scan, what they leave out, and the prices behind them. */
export function DiscoverySummary({ report }: { report: DiscoveryReport }) {
  const { totals, pricing } = report;
  const { cost, lowConfidence: low } = totals;
  const money = (value: number) => formatMoney(value, pricing?.currency);
  const lowResources = `${formatAmount(low.cpuCores)} cores · ${formatAmount(low.memoryGiB)} GiB`;
  return (
    <div>
      <StatStrip aria-label="Discovery totals" className="rounded-md border">
        {cost && (
          <StatTile
            label="Net savings"
            title="What the requests shrink minus what under-provisioned containers need more, without decreases of low confidence"
            value={
              <span className={TONE_TEXT[changeTone(-cost.netPerMonth)]}>
                {money(cost.netPerMonth)}
                <span className="ml-1 font-sans text-xs text-subtle">/ month</span>
              </span>
            }
            detail={`${money(cost.reclaimablePerMonth)} saved · ${money(cost.increasePerMonth)} more`}
          />
        )}
        <Requests label="CPU requests" unit="cores" requested={totals.requestedCpuCores} saved={totals.cpuCores} />
        <Requests label="Memory requests" unit="GiB" requested={totals.requestedMemoryGiB} saved={totals.memoryGiB} />
        <StatTile
          label="Low confidence"
          title={`${pluralCount(low.workloads, 'workload')} could also shrink by ${lowResources}, but the measured usage may not represent them. Sartor does not lower their requests automatically.`}
          value={
            low.workloads === 0 ? (
              'None'
            ) : low.cost ? (
              <>
                {money(low.cost.reclaimablePerMonth)}
                <span className="ml-1 font-sans text-xs text-subtle">/ month</span>
              </>
            ) : (
              lowResources
            )
          }
          detail={<Wrapped>{low.workloads === 0 ? 'every decrease is counted' : `${pluralCount(low.workloads, 'workload')}, not counted`}</Wrapped>}
        />
        <StatTile
          label="Under-provisioned"
          value={<span className={totals.underProvisioned > 0 ? 'text-warn' : undefined}>{formatCount(totals.underProvisioned)}</span>}
          title="Workloads with too little CPU or memory. The ones that were OOM-killed or throttled never count as a saving."
          detail={<Wrapped>{formatCount(totals.protected)} OOM-killed or throttled</Wrapped>}
        />
        <StatTile
          label="Workloads analyzed"
          value={formatCount(totals.analyzed)}
          title="Signals are unknown when the metrics do not tell whether a workload was OOM-killed or throttled. It is not known to be healthy."
          detail={
            <Wrapped>
              of {formatCount(totals.workloads)}
              {totals.signalsUnknown > 0 && <span className="text-warn"> · signals unknown for {formatCount(totals.signalsUnknown)}</span>}
            </Wrapped>
          }
        />
      </StatStrip>
      <div className="mt-2 max-w-[70rem] space-y-1 text-xs text-subtle">
        <p>
          {usageText(report)}
          {!report.comparisonWindow && totals.analyzed > 0 && (
            <span className="text-warn">
              {' '}
              No workload could be compared with a longer window, so one that was unusually quiet can count as a saving here.
            </span>
          )}
        </p>
        <PricingNote pricing={pricing} />
        {!cost && !pricing?.note && <p className="text-warn">There are no prices, so savings are only shown as CPU and memory.</p>}
        <p>
          {cost && 'Savings are the price of the requested CPU and memory; the bill only drops when the freed capacity is removed from the cluster. '}
          Fit profiles and the settings of Tailorings are not used, so the figures of a workload can differ from those of its Tailoring.
        </p>
      </div>
    </div>
  );
}
