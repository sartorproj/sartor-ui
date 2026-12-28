import type { FleetReport } from '@/lib/api';
import {
  FLEET_RESOURCES,
  FLEET_RESOURCE_LABELS,
  fleetChange,
  fleetProgress,
  fleetUnit,
  formatDay,
  formatStep,
  lastValue,
  type FleetResourceName,
} from '@/lib/fleet';
import { changeTone, formatChangePercent, formatCompactAmount, formatSignedCompactAmount, isFiniteNumber, TONE_TEXT } from '@/lib/format';
import { cn } from '@/lib/utils';
import { StatStrip, StatTile } from '../ops';

function Amount({ resource, value }: { resource: FleetResourceName; value: number | undefined }) {
  const unit = fleetUnit(resource, value);
  return (
    <>
      {formatCompactAmount(isFiniteNumber(value) ? value / unit.size : undefined)}
      <span className="ml-1 font-sans text-xs text-subtle">{unit.label}</span>
    </>
  );
}

function RequestedTile({ resource, report }: { resource: FleetResourceName; report?: FleetReport }) {
  const label = `${FLEET_RESOURCE_LABELS[resource]} requested`;
  if (!report) return <StatTile label={label} value="" loading />;
  const change = fleetChange(report.timestamps, report[resource]?.requested);
  const loading = (fleetProgress(report)?.missing.length ?? 0) > 0;
  const unit = fleetUnit(resource, Math.abs(change?.change ?? 0));
  return (
    <StatTile
      label={label}
      value={<Amount resource={resource} value={change?.last} />}
      delta={
        change && !loading ? (
          <span className={cn('font-mono text-xs tabular-nums', TONE_TEXT[changeTone(change.change)])}>{formatChangePercent(change.percent)}</span>
        ) : undefined
      }
      detail={
        loading ? 'reading older days…' : change ? `${formatSignedCompactAmount(change.change / unit.size)} ${unit.label} since ${formatDay(change.firstAt)}` : 'no data'
      }
    />
  );
}

function UsedTile({ resource, report }: { resource: FleetResourceName; report?: FleetReport }) {
  const label = `${FLEET_RESOURCE_LABELS[resource]} used`;
  if (!report) return <StatTile label={label} value="" loading />;
  const used = lastValue(report[resource]?.usage);
  return (
    <StatTile
      label={label}
      value={<Amount resource={resource} value={used} />}
      detail={used === undefined ? 'no data' : `average over the last ${formatStep(report.stepSeconds)}`}
    />
  );
}

/** Requests now against the start of the window, and usage. */
export function FleetHeadline({ report }: { report?: FleetReport }) {
  return (
    <StatStrip aria-label="Fleet totals" className="rounded-lg border">
      {FLEET_RESOURCES.map((r) => [
        <RequestedTile key={`${r}-requested`} resource={r} report={report} />,
        <UsedTile key={`${r}-used`} resource={r} report={report} />,
      ])}
    </StatStrip>
  );
}
