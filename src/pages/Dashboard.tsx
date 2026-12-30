import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../lib/api';
import type { AtelierSummary } from '../lib/api';
import { CheckCircle, AlertCircle } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { PageBody, PageHeader, Pill, Skeleton, StatStrip, StatTile } from '@/components/ops';
import { FleetOverview } from '@/components/overview/FleetOverview';
import { changeRequestLabel } from '@/lib/fleet';
import { formatCount } from '@/lib/format';
import { inClusters, useSelectedClusters, useServer } from '@/lib/server';
import type { Schemas } from '@/lib/v2/client';
import { workloadsQuery } from '@/lib/v2/queries';
import { ErrorNote } from '@/components/AnalyticsNotes';
import { metricsSource } from '@/lib/metricsSource';

function ConnectionRow({ label, connected }: { label: string; connected: boolean }) {
  return (
    <div className="flex items-center justify-between border-b border-border/60 px-4 py-2.5 last:border-0">
      <span className="text-[13px] font-medium">{label}</span>
      {connected ? (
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

/** Counts of the Tailorings in the picked clusters. */
function Counts({ gitProvider }: { gitProvider?: string }) {
  const { clusters, showClusters, v1 } = useServer();
  const [selected] = useSelectedClusters();
  const { data: scan, isLoading, error, refetch } = useQuery(workloadsQuery());
  const profiles = useQuery({ queryKey: ['fitprofiles'], queryFn: () => apiClient.listFitProfiles(), enabled: v1 });

  if (!scan && error) return <ErrorNote error={error} onRetry={refetch} what="the Tailorings" />;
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
      <StatTile loading={isLoading} label="Total Tailorings" value={formatCount(total)} detail={`${activeText} active · ${pausedText} paused`} />
      <StatTile loading={isLoading} label="Active Tailorings" value={<span className="text-good">{activeText}</span>} />
      <StatTile loading={isLoading} label="Paused Tailorings" value={<span className="text-warn">{pausedText}</span>} />
      <StatTile
        loading={isLoading}
        label={`Open ${changeRequestLabel({ provider, number: 0 })}s`}
        value={<span className="text-info">{countBy(items, 'open')}</span>}
        detail={`${countBy(items, 'merged')} merged · ${countBy(items, 'closed')} closed`}
      />
      {profiles.data && <StatTile label="Fit Profiles" value={formatCount(profiles.data.length)} />}
    </StatStrip>
  );
}

export default function Dashboard() {
  const { info, showClusters, v1 } = useServer();
  const { data: atelier, isLoading: atelierLoading } = useQuery<AtelierSummary>({
    queryKey: ['atelier'],
    queryFn: () => apiClient.getAtelier(),
    enabled: v1,
  });

  const source = atelier && metricsSource(atelier);

  return (
    <>
      <PageHeader crumbs={[{ label: 'Overview' }]} clusters="switch" description="What your workloads request and use, and what Sartor changed" />
      <PageBody>
        <FleetOverview />
        <Counts gitProvider={atelier?.gitProviderType} />

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          {atelierLoading && <Skeleton className="h-40" />}
          {atelier && source && (
            <Card>
              <CardHeader>
                <CardTitle>Atelier Configuration</CardTitle>
                <CardDescription>Connection status and configuration{showClusters && info && ` of ${info.cluster}`}</CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                <ConnectionRow label={source.label} connected={source.connected} />
                <ConnectionRow label="Git Provider" connected={atelier.gitProviderConnected} />
                {atelier.argoCDEnabled && <ConnectionRow label="ArgoCD" connected={atelier.argoCDConnected} />}
                {atelier.openCostEnabled && <ConnectionRow label="OpenCost" connected={atelier.openCostConnected} />}
                <div className="flex items-center justify-between px-4 py-2.5">
                  <span className="text-[13px] font-medium">Managed Tailorings</span>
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
