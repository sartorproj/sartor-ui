import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../lib/api';
import type { DashboardStats, AtelierSummary } from '../lib/api';
import { CheckCircle, AlertCircle } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { PageBody, PageHeader, Pill, Skeleton, StatStrip, StatTile } from '@/components/ops';
import { FleetOverview } from '@/components/overview/FleetOverview';
import { changeRequestLabel } from '@/lib/fleet';
import { formatCount } from '@/lib/format';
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

export default function Dashboard() {
  const { data: stats, isLoading: statsLoading } = useQuery<DashboardStats>({
    queryKey: ['dashboard-stats'],
    queryFn: () => apiClient.getDashboardStats(),
    refetchInterval: 30000, // Refresh every 30 seconds
  });

  const { data: atelier, isLoading: atelierLoading } = useQuery<AtelierSummary>({
    queryKey: ['atelier'],
    queryFn: () => apiClient.getAtelier(),
  });

  const source = atelier && metricsSource(atelier);

  return (
    <>
      <PageHeader crumbs={[{ label: 'Overview' }]} description="What your workloads request and use, and what Sartor changed" />
      <PageBody>
        <FleetOverview />
        <StatStrip className="rounded-lg border">
          <StatTile
            loading={statsLoading}
            label="Total Tailorings"
            value={formatCount(stats?.totalTailorings ?? 0)}
            detail={`${formatCount(stats?.activeTailorings ?? 0)} active · ${formatCount(stats?.pausedTailorings ?? 0)} paused`}
          />
          <StatTile loading={statsLoading} label="Active Tailorings" value={<span className="text-good">{formatCount(stats?.activeTailorings ?? 0)}</span>} />
          <StatTile loading={statsLoading} label="Paused Tailorings" value={<span className="text-warn">{formatCount(stats?.pausedTailorings ?? 0)}</span>} />
          <StatTile
            loading={statsLoading}
            label={`Open ${changeRequestLabel({ provider: atelier?.gitProviderType ?? '', number: 0 })}s`}
            value={<span className="text-info">{formatCount(stats?.openPRs ?? 0)}</span>}
            detail={`${formatCount(stats?.mergedPRs ?? 0)} merged · ${formatCount(stats?.closedPRs ?? 0)} closed`}
          />
          <StatTile loading={statsLoading} label="Fit Profiles" value={formatCount(stats?.totalFitProfiles ?? 0)} />
        </StatStrip>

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
