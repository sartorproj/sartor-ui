import { useQuery } from '@tanstack/react-query';
import { Panel } from '@/components/Page';
import { State } from '@/components/State';
import { useSelectedClusters, useServer } from '@/lib/server';
import { policiesQuery, savingsQuery } from '@/lib/v2/queries';
import { FollowAction } from '../workloads/FollowAction';
import { NothingFollowed } from '../workloads/NothingFollowed';
import { missingAtStart, type Missing } from './firstStart';

/** The place for the first steps of an installation: replace what this draws to show them all. */
function FirstSteps({ missing }: { missing: Missing }) {
  if (missing === 'workloads') return <NothingFollowed />;
  return (
    <Panel flush>
      {missing === 'data' ? (
        <State kind="empty" title="No workload is analyzed yet">
          The first recommendations are here as soon as there is usage to analyze.
        </State>
      ) : (
        <State kind="empty" title="There is no policy yet" action={<FollowAction />}>
          The workloads are followed because each has a Tailoring. A policy follows many at once, and sets the limits for them.
        </State>
      )}
    </Panel>
  );
}

/** On Home until the installation has data and a policy, whatever clusters are picked. */
export function GettingStarted() {
  const { info } = useServer();
  const [selected] = useSelectedClusters();
  const all = useQuery(savingsQuery([]));
  const picked = useQuery(savingsQuery(selected));
  const counts = all.data?.tailorings;
  const asks = missingAtStart(info, counts, 0) === 'policy';
  const policies = useQuery({ ...policiesQuery(), enabled: asks });
  const missing = missingAtStart(info, counts, policies.data?.items.length);
  if (missing) return <FirstSteps missing={missing} />;
  return picked.data?.tailorings.total === 0 ? <NothingFollowed /> : null;
}
