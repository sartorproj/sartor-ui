import { useQuery } from '@tanstack/react-query';
import { Panel } from '@/components/Page';
import { State } from '@/components/State';
import { useSelectedClusters } from '@/lib/server';
import { savingsQuery } from '@/lib/v2/queries';
import { NothingFollowed } from '../workloads/NothingFollowed';
import { missingAtStart, type Missing } from './firstStart';

/** The place for the first steps of an installation: replace what this draws to show them all. */
function FirstSteps({ missing }: { missing: Missing }) {
  if (missing === 'workloads') return <NothingFollowed />;
  return (
    <Panel flush>
      <State kind="empty" title="No workload is analyzed yet">
        The first recommendations are here as soon as there is usage to analyze.
      </State>
    </Panel>
  );
}

/** On Home until the installation follows workloads and has data, whatever clusters are picked. */
export function GettingStarted() {
  const [selected] = useSelectedClusters();
  const all = useQuery(savingsQuery([]));
  const picked = useQuery(savingsQuery(selected));
  const missing = missingAtStart(all.data?.tailorings);
  if (missing) return <FirstSteps missing={missing} />;
  return picked.data?.tailorings.total === 0 ? <NothingFollowed /> : null;
}
