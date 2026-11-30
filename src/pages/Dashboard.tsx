import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../lib/api';
import type { DashboardStats, AtelierSummary } from '../lib/api';
import { CheckCircle, AlertCircle } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { PageBody, PageHeader, PageLoading, Pill, StatStrip, StatTile } from '@/components/ops';
import { displayText, formatCount } from '@/lib/format';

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

  const header = <PageHeader crumbs={[{ label: 'Dashboard' }]} description="Overview of your Sartor resource optimization" />;

  if (statsLoading || atelierLoading) {
    return (
      <>
        {header}
        <PageLoading label="Loading dashboard" />
      </>
    );
  }

  const savings = displayText(stats?.totalSavings, '');

  return (
    <>
      {header}
      <PageBody>
        <StatStrip className="rounded-lg border">
          <StatTile
            label="Total Tailorings"
            value={formatCount(stats?.totalTailorings ?? 0)}
            detail={`${formatCount(stats?.activeTailorings ?? 0)} active · ${formatCount(stats?.pausedTailorings ?? 0)} paused`}
          />
          <StatTile label="Active Tailorings" value={<span className="text-good">{formatCount(stats?.activeTailorings ?? 0)}</span>} />
          <StatTile label="Paused Tailorings" value={<span className="text-warn">{formatCount(stats?.pausedTailorings ?? 0)}</span>} />
          <StatTile
            label="Open PRs"
            value={<span className="text-info">{formatCount(stats?.openPRs ?? 0)}</span>}
            detail={`${formatCount(stats?.mergedPRs ?? 0)} merged · ${formatCount(stats?.closedPRs ?? 0)} closed`}
          />
          <StatTile label="Fit Profiles" value={formatCount(stats?.totalFitProfiles ?? 0)} />
        </StatStrip>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          {atelier && (
            <Card>
              <CardHeader>
                <CardTitle>Atelier Configuration</CardTitle>
                <CardDescription>Connection status and configuration</CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                <ConnectionRow label="Prometheus" connected={atelier.prometheusConnected} />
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

          {savings && (
            <Card className="border-good/30 bg-good/5">
              <CardHeader>
                <CardTitle>Estimated Monthly Savings</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="whitespace-nowrap font-mono text-3xl tabular-nums text-good">{savings}</p>
              </CardContent>
            </Card>
          )}
        </div>
      </PageBody>
    </>
  );
}
