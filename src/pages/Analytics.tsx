import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Check, Link2 } from 'lucide-react';
import { apiClient, EndpointUnavailableError, type OpenCostHealthStatus } from '@/lib/api';
import { ANALYTICS_RESOURCES_SECTION, isOpenCostReady, legacyAnalyticsView, type QueryView } from '@/lib/analytics';
import { OpenCostGate } from '@/components/OpenCostGate';
import { SavingsSummary } from '@/components/SavingsSummary';
import { TopGains } from '@/components/TopGains';
import { PageBody, PageHeader, Pill } from '@/components/ops';
import { Button } from '@/components/ui/button';
import { FilterSidebar } from '@/components/analytics/FilterSidebar';
import { OpenCostPanels } from '@/components/analytics/OpenCostPanels';
import { Banner, FilterChips, WorkloadExplorerMain } from '@/components/analytics/WorkloadExplorer';
import { VerifiedSavings } from '@/components/analytics/VerifiedSavings';
import { useWorkloadExplorer } from '@/components/analytics/useWorkloadExplorer';

const RESOURCES_HASH = `#${ANALYTICS_RESOURCES_SECTION}`;

function useLegacyViewRedirect() {
  const location = useLocation();
  const navigate = useNavigate();
  const target = legacyAnalyticsView(location.search, location.hash);
  const search = target?.search;
  const hash = target?.hash;
  const state = location.state;
  useEffect(() => {
    if (search === undefined || hash === undefined) return;
    navigate({ search, hash }, { replace: true, state });
  }, [search, hash, state, navigate]);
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

/** Cluster capacity, utilisation and cost from OpenCost; nothing else on the page shows these. */
function ResourcesSection({ health, ready = true }: { health: QueryView<OpenCostHealthStatus>; ready?: boolean }) {
  const { hash } = useLocation();
  // Content above loads after the first render and would push the section down, so jump again once it has.
  useEffect(() => {
    if (hash === RESOURCES_HASH) document.getElementById(ANALYTICS_RESOURCES_SECTION)?.scrollIntoView({ block: 'start' });
  }, [hash, ready]);
  return (
    <section id={ANALYTICS_RESOURCES_SECTION} aria-labelledby="resources-title" className="shrink-0 scroll-mt-2 border-t border-border px-5 py-5">
      <h2 id="resources-title" className="text-[14px] font-semibold text-foreground">
        Resources &amp; cost
      </h2>
      <p className="mb-4 mt-0.5 text-[12px] text-subtle">Cluster capacity, utilisation and cost from OpenCost.</p>
      <OpenCostGate health={health}>
        <OpenCostPanels />
      </OpenCostGate>
    </section>
  );
}

function LegacySavings({ health }: { health: QueryView<OpenCostHealthStatus> }) {
  return (
    <div className="flex-1 overflow-y-auto">
      <Banner tone="warn">
        The workload savings explorer needs a newer Sartor server (GET /api/v1/analytics/savings/workloads). The summary below comes from the
        older savings endpoint.
      </Banner>
      <PageBody>
        <SavingsSummary />
        <TopGains />
      </PageBody>
      <ResourcesSection health={health} />
    </div>
  );
}

export default function Analytics() {
  useLegacyViewRedirect();
  const explorer = useWorkloadExplorer();
  const health = useQuery<OpenCostHealthStatus>({
    queryKey: ['opencost-health'],
    queryFn: () => apiClient.getOpenCostHealth(),
    refetchInterval: 60000,
  });
  const verified = useQuery({
    queryKey: ['analytics-verified-savings'],
    queryFn: () => apiClient.getVerifiedSavings(),
    refetchInterval: 60000,
    retry: (failures, err) => !(err instanceof EndpointUnavailableError) && failures < 1,
  });

  return (
    <div className="flex h-screen overflow-hidden">
      {!explorer.unavailable && (
        <FilterSidebar
          className="hidden md:flex"
          filters={explorer.state}
          facets={explorer.derived?.facets}
          facetsLoading={explorer.scan.isLoading}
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
          crumbs={[{ label: 'Analytics' }]}
          actions={
            <>
              <OpenCostStatus health={health} />
              <CopyLink />
            </>
          }
        >
          <FilterChips explorer={explorer} />
        </PageHeader>
        {explorer.unavailable ? (
          <LegacySavings health={health} />
        ) : (
          <WorkloadExplorerMain
            explorer={explorer}
            after={
              <>
                <VerifiedSavings query={verified} />
                <ResourcesSection health={health} ready={!!explorer.report && !explorer.scan.isLoading && !verified.isLoading && !health.isLoading} />
              </>
            }
          />
        )}
      </div>
    </div>
  );
}
