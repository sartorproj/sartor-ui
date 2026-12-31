import { BadRequestError } from '@/lib/api';
import { FLEET_WINDOW_OPTIONS, openSavingsPerMonth, scopeLabel } from '@/lib/fleet';
import { Segmented } from '../detail/primitives';
import { CoverageNote } from '../CoverageNote';
import { PricingNote } from '../PricingNote';
import { Button } from '../ui/button';
import { FleetHeadline } from './FleetHeadline';
import { FleetSection } from './FleetSection';
import { MergedChanges } from './MergedChanges';
import { MultiSelect } from './MultiSelect';
import { TopMovers } from './TopMovers';
import { TrendSection } from './TrendSection';
import { useFleetOverview } from './useFleetOverview';

/** Total requests, limits and usage over time, with the filters that apply to everything under them. */
export function FleetOverview() {
  const { view, scope, workloads, noTailorings, fleet, scan, namespaces, update } = useFleetOverview();

  const report = fleet.data;
  const pricing = report?.savings?.pricing ?? scan.data?.pricing;
  const headline = report ? report.supported : !fleet.error;
  return (
    <>
      <div role="group" aria-label="Fleet filters" className="flex flex-wrap items-center gap-2">
        <Segmented
          label="Scope"
          options={[
            { value: 'managed', label: scopeLabel('managed', workloads) },
            { value: 'all', label: scopeLabel('all') },
          ]}
          value={scope}
          onChange={(value) => update({ scope: value })}
        />
        {(namespaces.length > 1 || view.namespaces.length > 0) && (
          <MultiSelect noun="namespaces" options={namespaces} selected={view.namespaces} onChange={(selected) => update({ namespaces: selected })} />
        )}
        {view.namespaces.length > 0 && (
          <Button variant="ghost" size="sm" onClick={() => update({ namespaces: [] })}>
            Clear filters
          </Button>
        )}
        <div className="ml-auto">
          <Segmented label="Window" options={FLEET_WINDOW_OPTIONS} value={view.window} onChange={(window) => update({ window })} />
        </div>
      </div>
      {headline && <FleetHeadline report={report} pricing={pricing} openPerMonth={scan.data && openSavingsPerMonth(scan.data.rows, view)} />}
      <CoverageNote coverage={report?.coverage} />
      <PricingNote pricing={pricing} />
      <FleetSection
        report={report}
        error={fleet.error}
        onRetry={fleet.error instanceof BadRequestError ? undefined : () => fleet.refetch()}
        noTailorings={noTailorings}
      />
      {report?.supported && (
        <>
          <MergedChanges report={report} />
          <TrendSection report={report} />
        </>
      )}
      <TopMovers scan={scan} view={view} />
    </>
  );
}
