import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle, AlertCircle } from 'lucide-react';
import { ComingWorkloads } from '@/components/ComingWorkloads';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { PageBody, PageHeader, Pill, Skeleton, StatStrip, StatTile } from '@/components/ops';
import { FleetOverview } from '@/components/overview/FleetOverview';
import { changeRequestLabel } from '@/lib/fleet';
import { formatCount } from '@/lib/format';
import { inClusters, useSelectedClusters, useServer } from '@/lib/server';
import type { Schemas } from '@/lib/v2/client';
import { atelierSummary } from '@/lib/v2/adapters';
import { isFresh } from '@/lib/firstStart';
import { FirstStart } from '@/components/FirstStart';
import { fitProfilesQuery, savingsQuery, settingsQuery, workloadsQuery } from '@/lib/v2/queries';
import { ErrorNote } from '@/components/AnalyticsNotes';
import { metricsSource } from '@/lib/metricsSource';

function ConnectionRow({ label, connected }: { label: string; connected?: boolean }) {
  return (
    <div className="flex items-center justify-between border-b border-border/60 px-4 py-2.5 last:border-0">
      <span className="text-[13px] font-medium">{label}</span>
      {connected === undefined ? (
        <Pill>Not checked yet</Pill>
      ) : connected ? (
        <Pill tone="good">
          <CheckCircle /> Connected
        </Pill>
      ) : (
        <Pill tone="bad">
          <AlertCircle /> Disconnected
        </Pill>
      )}
    </div>
  );
}

const countBy = (items: Schemas['Workload'][], state: string) => formatCount(items.filter((w) => w.pullRequest?.state === state).length);

/** Counts of the workloads in the picked clusters. */
function Counts({ gitProvider }: { gitProvider?: string }) {
  const { clusters, showClusters } = useServer();
  const [selected] = useSelectedClusters();
  const { data: scan, isLoading, error, refetch } = useQuery(workloadsQuery());
  const profiles = useQuery(fitProfilesQuery(selected));

  if (!scan && error) return <ErrorNote error={error} onRetry={refetch} what="the workloads" />;
  const items = scan?.items.filter((w) => inClusters(selected, w.cluster)) ?? [];
  const paused = items.filter((w) => w.paused).length;
  const total = scan && selected.length === 0 ? scan.total : items.length;
  const [activeText, pausedText] = [formatCount(items.length - paused), formatCount(paused)];
  const provider = gitProvider ?? items.find((w) => w.pullRequest?.provider)?.pullRequest?.provider ?? '';
  return (
    <StatStrip className="rounded-lg border">
      {showClusters && (
        <StatTile
          label="Clusters"
          value={formatCount(clusters.filter((c) => inClusters(selected, c.name)).length)}
          detail={selected.length > 0 ? `of ${formatCount(clusters.length)}` : <Link to="/clusters" className="text-primary hover:underline">Compare them</Link>}
        />
      )}
      <StatTile loading={isLoading} label="Workloads" value={formatCount(total)} detail={`${activeText} active · ${pausedText} paused`} />
      <StatTile loading={isLoading} label="Active workloads" value={<span className="text-good">{activeText}</span>} />
      <StatTile loading={isLoading} label="Paused workloads" value={<span className="text-warn">{pausedText}</span>} />
      <StatTile
        loading={isLoading}
        label={`Open ${changeRequestLabel({ provider, number: 0 })}s`}
        value={<span className="text-info">{countBy(items, 'open')}</span>}
        detail={`${countBy(items, 'merged')} merged · ${countBy(items, 'closed')} closed`}
      />
      {profiles.data && <StatTile label="Fit Profiles" title="Fit Profiles in the selected clusters" value={formatCount(profiles.data.items.length)} />}
    </StatStrip>
  );
}

export default function Dashboard() {
  const { data: savings } = useQuery(savingsQuery([]));
  return isFresh(savings?.tailorings) ? <FirstStart /> : <Overview />;
}

function Overview() {
  const { data: settings, isLoading: atelierLoading } = useQuery(settingsQuery());
  const { data: scan } = useQuery(workloadsQuery());
  const atelier = settings && atelierSummary(settings, scan?.total ?? 0);

  const source = atelier && metricsSource(atelier);

  return (
    <>
      <PageHeader crumbs={[{ label: 'Home' }]} clusters="switch" description="What your workloads request and use, and what Sartor changed" />
      <PageBody>
        <ComingWorkloads />
        <FleetOverview />
        <Counts gitProvider={atelier?.gitProviderType} />

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          {atelierLoading && <Skeleton className="h-40" />}
          {atelier && source && (
            <Card>
              <CardHeader>
                <CardTitle>Atelier Configuration</CardTitle>
                <CardDescription>Connection status and configuration</CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                <ConnectionRow label={source.label} connected={source.connected} />
                <ConnectionRow label="Git Provider" connected={atelier.gitProviderConnected} />
                {atelier.argoCDEnabled && <ConnectionRow label="ArgoCD" connected={atelier.argoCDConnected} />}
                {atelier.openCostEnabled && <ConnectionRow label="OpenCost" connected={atelier.openCostConnected} />}
                <div className="flex items-center justify-between px-4 py-2.5">
                  <span className="text-[13px] font-medium">Managed workloads</span>
                  <span className="font-mono text-[13px] tabular-nums">{formatCount(atelier.managedTailorings)}</span>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </PageBody>
    </>
  );
}
