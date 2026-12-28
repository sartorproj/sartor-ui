import { BadRequestError, EndpointUnavailableError } from '@/lib/api';
import { FLEET_WINDOW_OPTIONS, scopeLabel } from '@/lib/fleet';
import { UnavailableNote } from '../AnalyticsNotes';
import { Segmented } from '../detail/primitives';
import { Button } from '../ui/button';
import { FleetHeadline } from './FleetHeadline';
import { FleetSection } from './FleetSection';
import { MergedChanges } from './MergedChanges';
import { MultiSelect } from './MultiSelect';
import { TopMovers } from './TopMovers';
import { TrendSection } from './TrendSection';
import { useFleetOverview } from './useFleetOverview';

export const FLEET_UNAVAILABLE_NOTE = 'Requests and usage over time need a newer Sartor server.';

/** Total requests, limits and usage over time, with the filters that apply to everything under them. */
export function FleetOverview() {
  const { view, scope, workloads, noTailorings, fleet, unavailable, scan, options, update } = useFleetOverview();
  if (unavailable) return <UnavailableNote>{FLEET_UNAVAILABLE_NOTE}</UnavailableNote>;

  const filtered = view.clusters.length + view.namespaces.length > 0;
  const report = fleet.data;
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
        {(options.clusters.length > 1 || view.clusters.length > 0) && (
          <MultiSelect noun="clusters" options={options.clusters} selected={view.clusters} onChange={(clusters) => update({ clusters })} />
        )}
        {(options.namespaces.length > 1 || view.namespaces.length > 0) && (
          <MultiSelect noun="namespaces" options={options.namespaces} selected={view.namespaces} onChange={(namespaces) => update({ namespaces })} />
        )}
        {filtered && (
          <Button variant="ghost" size="sm" onClick={() => update({ clusters: [], namespaces: [] })}>
            Clear filters
          </Button>
        )}
        <div className="ml-auto">
          <Segmented label="Window" options={FLEET_WINDOW_OPTIONS} value={view.window} onChange={(window) => update({ window })} />
        </div>
      </div>
      {headline && <FleetHeadline report={report} />}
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
      {!(scan.error instanceof EndpointUnavailableError) && <TopMovers scan={scan} view={view} />}
    </>
  );
}
