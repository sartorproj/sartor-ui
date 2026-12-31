import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Check, Link2 } from 'lucide-react';
import { openCostProblem } from '@/lib/analytics';
import { apiV2 } from '@/lib/v2/api';
import { retryUnlessFinal } from '@/lib/v2/client';
import { ANALYTICS_RESOURCES_SECTION, isOpenCostReady, legacyAnalyticsView } from '@/lib/analytics';
import { currentCostsQuery } from '@/lib/v2/queries';
import { OpenCostGate } from '@/components/OpenCostGate';
import { PageHeader, Pill } from '@/components/ops';
import { Button } from '@/components/ui/button';
import { FilterSidebar } from '@/components/analytics/FilterSidebar';
import { OpenCostPanels } from '@/components/analytics/OpenCostPanels';
import { FilterChips, WorkloadExplorerMain } from '@/components/analytics/WorkloadExplorer';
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

function OpenCostStatus({ ready, loading }: { ready: boolean; loading: boolean }) {
  if (loading && !ready) return <Pill tone="neutral">Checking OpenCost…</Pill>;
  return ready ? <Pill tone="good">OpenCost live</Pill> : <Pill tone="neutral">OpenCost unavailable</Pill>;
}

/** Cluster capacity, utilisation and cost from OpenCost; nothing else on the page shows these. */
function ResourcesSection({ ready, loading, problem, settled = true }: { ready: boolean; loading: boolean; problem?: string; settled?: boolean }) {
  const { hash } = useLocation();
  // Content above loads after the first render and would push the section down, so jump again once it has.
  useEffect(() => {
    if (hash === RESOURCES_HASH) document.getElementById(ANALYTICS_RESOURCES_SECTION)?.scrollIntoView({ block: 'start' });
  }, [hash, settled]);
  return (
    <section id={ANALYTICS_RESOURCES_SECTION} aria-labelledby="resources-title" className="shrink-0 scroll-mt-2 border-t border-border px-5 py-5">
      <h2 id="resources-title" className="text-[14px] font-semibold text-foreground">
        Resources &amp; cost
      </h2>
      <p className="mb-4 mt-0.5 text-[12px] text-subtle">Cluster capacity, utilisation and cost from OpenCost.</p>
      <OpenCostGate ready={ready} loading={loading} problem={problem}>
        <OpenCostPanels />
      </OpenCostGate>
    </section>
  );
}

export default function Analytics() {
  useLegacyViewRedirect();
  const explorer = useWorkloadExplorer();
  const clusters = explorer.state.clusters;
  const current = useQuery(currentCostsQuery());
  const openCostReady = isOpenCostReady(current.data);
  const openCostProblemText = openCostProblem(current.data, current.error);
  const verified = useQuery({
    queryKey: ['v2', 'verified-savings', clusters],
    queryFn: () => apiV2.getVerifiedSavings(clusters),
    refetchInterval: 60000,
    retry: retryUnlessFinal,
  });

  return (
    <div className="flex h-[calc(100dvh-var(--bottom-bar))] overflow-hidden">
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
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <PageHeader
          crumbs={[{ label: 'Savings' }]}
          clusters="switch"
          actions={
            <>
              <OpenCostStatus ready={openCostReady} loading={current.isLoading} />
              <CopyLink />
            </>
          }
        >
          <FilterChips explorer={explorer} />
        </PageHeader>
          <WorkloadExplorerMain
            explorer={explorer}
            after={
              <>
                <VerifiedSavings query={verified} clusters={clusters} />
                <ResourcesSection ready={openCostReady} loading={current.isLoading} problem={openCostProblemText} settled={!!explorer.report && !explorer.scan.isLoading && !verified.isLoading && !current.isLoading} />
              </>
            }
          />
      </div>
    </div>
  );
}
