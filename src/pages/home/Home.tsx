import { Navigate, useSearchParams } from 'react-router';
import { ComingWorkloads } from '@/components/ComingWorkloads';
import { Page } from '@/components/Page';
import { useServer } from '@/lib/server';
import { AttentionList } from './AttentionList';
import { GettingStarted } from './GettingStarted';
import { headline } from './headline';
import { LatestChanges } from './LatestChanges';
import { SavingsSummary } from './SavingsSummary';
import { useAttention } from './useAttention';

/** The totals over time were on this page, with these filters in the address. */
const MOVED = ['window', 'scope', 'namespace'];

export default function Home() {
  const { info } = useServer();
  const [params] = useSearchParams();
  const attention = useAttention();
  if (MOVED.some((name) => params.has(name))) return <Navigate to={{ pathname: '/savings', search: `?${params}` }} replace />;
  return (
    <Page {...headline(attention, info?.problems?.length ?? 0)} clusters="switch">
      <ComingWorkloads />
      <AttentionList attention={attention} />
      <GettingStarted />
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-2">
        <LatestChanges />
        <SavingsSummary />
      </div>
    </Page>
  );
}
