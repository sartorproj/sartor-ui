import { useQuery } from '@tanstack/react-query';
import { Navigate, useSearchParams } from 'react-router';
import { ComingWorkloads } from '@/components/ComingWorkloads';
import { Page } from '@/components/Page';
import { useSelectedClusters, useServer } from '@/lib/server';
import { savingsQuery } from '@/lib/v2/queries';
import { NothingFollowed } from '../workloads/NothingFollowed';
import { AttentionList } from './AttentionList';
import { headline } from './headline';
import { LatestChanges } from './LatestChanges';
import { SavingsSummary } from './SavingsSummary';
import { useAttention } from './useAttention';

/** The totals over time were on this page, with these filters in the address. */
const MOVED = ['window', 'scope', 'namespace'];

export default function Home() {
  const { info } = useServer();
  const [params] = useSearchParams();
  const [selected] = useSelectedClusters();
  const attention = useAttention();
  const savings = useQuery(savingsQuery(selected));
  if (MOVED.some((name) => params.has(name))) return <Navigate to={{ pathname: '/savings', search: `?${params}` }} replace />;
  return (
    <Page {...headline(attention, info?.problems?.length ?? 0)} clusters="switch">
      <ComingWorkloads />
      <AttentionList attention={attention} />
      {savings.data?.tailorings.total === 0 && <NothingFollowed />}
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-2">
        <LatestChanges />
        <SavingsSummary />
      </div>
    </Page>
  );
}
