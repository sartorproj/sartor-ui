import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Check, Link2 } from 'lucide-react';
import { apiClient, type OpenCostHealthStatus } from '@/lib/api';
import { isOpenCostReady } from '@/lib/analytics';
import { viewLabel } from '@/lib/workloadDisplay';
import { cn } from '@/lib/utils';
import { OpenCostGate } from '@/components/OpenCostGate';
import { SavingsSummary } from '@/components/SavingsSummary';
import { TopGains } from '@/components/TopGains';
import { PageBody, PageHeader, Pill } from '@/components/ops';
import { Button } from '@/components/ui/button';
import { FilterSidebar } from '@/components/analytics/FilterSidebar';
import { OpenCostPanels } from '@/components/analytics/OpenCostPanels';
import { Banner, FilterChips, WorkloadExplorerMain } from '@/components/analytics/WorkloadExplorer';
import { useWorkloadExplorer, type WorkloadExplorer } from '@/components/analytics/useWorkloadExplorer';

const TABS = [
  ['savings', 'Savings'],
  ['gains', 'Biggest gains'],
  ['resources', 'Resources & cost'],
] as const;
type Tab = (typeof TABS)[number][0];

function parseTab(value: string | null): Tab {
  return TABS.find(([t]) => t === value)?.[0] ?? 'savings';
}

function CopyLink() {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };
  return (
    <Button variant="outline" size="sm" className="h-7 gap-1.5 text-xs" onClick={copy} title="Copy a link to this view">
      {copied ? <Check className="h-3.5 w-3.5" /> : <Link2 className="h-3.5 w-3.5" />}
      {copied ? 'Copied' : 'Copy link'}
    </Button>
  );
}

function OpenCostStatus({ health }: { health: { data?: OpenCostHealthStatus; isLoading: boolean } }) {
  if (health.isLoading && !health.data) return <Pill tone="neutral">Checking OpenCost…</Pill>;
  return isOpenCostReady(health.data) ? <Pill tone="good">OpenCost live</Pill> : <Pill tone="neutral">OpenCost unavailable</Pill>;
}

function LegacySavings() {
  return (
    <div className="flex-1 overflow-y-auto">
      <Banner tone="warn">
        The workload savings explorer needs a newer Sartor server (GET /api/v1/analytics/savings/workloads). The summary below comes from the
        older savings endpoint.
      </Banner>
      <PageBody>
        <SavingsSummary />
      </PageBody>
    </div>
  );
}

function SavingsTab({ explorer }: { explorer: WorkloadExplorer }) {
  if (explorer.unavailable) return <LegacySavings />;
  return <WorkloadExplorerMain explorer={explorer} />;
}

export default function Analytics() {
  const [params, setParams] = useSearchParams();
  const tab = parseTab(params.get('view'));
  const explorer = useWorkloadExplorer();
  const health = useQuery<OpenCostHealthStatus>({
    queryKey: ['opencost-health'],
    queryFn: () => apiClient.getOpenCostHealth(),
    refetchInterval: 60000,
  });

  const setTab = (next: Tab) => {
    const p = new URLSearchParams(params);
    if (next === 'savings') p.delete('view');
    else p.set('view', next);
    setParams(p);
  };
  const showSidebar = tab === 'savings' && !explorer.unavailable;
  const facetsLoading = explorer.scan.isLoading;

  return (
    <div className="flex h-screen overflow-hidden">
      {showSidebar && (
        <FilterSidebar
          className="hidden md:flex"
          filters={explorer.state}
          facets={explorer.derived?.facets}
          facetsLoading={facetsLoading}
          facetsPartial={explorer.scan.data?.truncated}
          facetsError={explorer.scanError}
          searchValue={explorer.searchValue}
          onSearch={explorer.onSearch}
          onChange={explorer.updateFilters}
          onReset={explorer.resetFilters}
        />
      )}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <PageHeader
          crumbs={[{ label: 'Analytics' }, { label: tab === 'savings' ? viewLabel(explorer.state) : TABS.find(([t]) => t === tab)![1] }]}
          actions={
            <>
              <OpenCostStatus health={health} />
              <CopyLink />
            </>
          }
        >
          <div role="tablist" aria-label="Analytics views" className="ml-2 inline-flex shrink-0 rounded-md border border-border bg-muted p-0.5">
            {TABS.map(([t, label]) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={tab === t}
                onClick={() => setTab(t)}
                className={cn(
                  'whitespace-nowrap rounded px-2.5 py-1 text-xs font-medium',
                  tab === t ? 'bg-background text-foreground shadow-sm ring-1 ring-border' : 'text-subtle hover:text-foreground',
                )}
              >
                {label}
              </button>
            ))}
          </div>
          {tab === 'savings' && <FilterChips explorer={explorer} />}
        </PageHeader>
        {tab === 'savings' && <SavingsTab explorer={explorer} />}
        {tab === 'gains' && (
          <div className="flex-1 overflow-y-auto">
            <PageBody>
              <TopGains />
            </PageBody>
          </div>
        )}
        {tab === 'resources' && (
          <div className="flex-1 overflow-y-auto">
            <PageBody>
              <OpenCostGate health={health}>
                <OpenCostPanels />
              </OpenCostGate>
            </PageBody>
          </div>
        )}
      </div>
    </div>
  );
}
