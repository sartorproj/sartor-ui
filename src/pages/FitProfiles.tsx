import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { CheckCircle, Sparkles, XCircle, MinusCircle } from 'lucide-react';
import { ErrorNote } from '@/components/AnalyticsNotes';
import { DataTable, type TableColumn } from '../components/DataTable';
import { EmptyState, PageBody, PageHeader, PageLoading, Pill } from '@/components/ops';
import { displayText, pluralCount } from '@/lib/format';
import { useSelectedClusters, useServer } from '@/lib/server';
import type { Schemas } from '@/lib/v2/client';
import { fitProfilesQuery } from '@/lib/v2/queries';

type FitProfile = Schemas['FitProfile'];

function StatusBadge({ profile }: { profile: FitProfile }) {
  if (!profile.validation)
    return (
      <Pill tone="neutral">
        <MinusCircle />
        Not checked
      </Pill>
    );
  return profile.validation.strategyValid && profile.validation.parametersValid ? (
    <Pill tone="good">
      <CheckCircle />
      Valid
    </Pill>
  ) : (
    <Pill tone="bad">
      <XCircle />
      Invalid
    </Pill>
  );
}

export default function FitProfiles() {
  const navigate = useNavigate();
  const { showClusters } = useServer();
  const [selected] = useSelectedClusters();
  const { data, isLoading, error, refetch } = useQuery(fitProfilesQuery(selected));
  const fitProfiles = data?.items;

  const header = (
    <PageHeader
      clusters="switch"
      crumbs={[{ label: 'Fit Profiles' }]}
      description="Optimization profiles with strategy-specific configurations, in every cluster"
      actions={fitProfiles && fitProfiles.length > 0 ? <span className="font-mono text-subtle">{fitProfiles.length} total</span> : undefined}
    />
  );

  if (isLoading) {
    return (
      <>
        {header}
        <PageLoading label="Loading Fit Profiles" />
      </>
    );
  }

  if (!fitProfiles) {
    return (
      <>
        {header}
        <PageBody>
          <ErrorNote error={error} onRetry={refetch} what="the Fit Profiles" />
        </PageBody>
      </>
    );
  }

  return (
    <>
      {header}
      <PageBody>
        {fitProfiles.length === 0 ? (
          <EmptyState icon={<Sparkles />} title="No Fit Profiles Found">
            Create a Fit Profile to define custom optimization strategies
          </EmptyState>
        ) : (
          <DataTable
            data={fitProfiles}
            columns={[
              {
                key: 'name',
                label: 'Name',
                sortable: true,
                render: (p) => (
                  <div className="max-w-[18rem] min-w-0">
                    <div className="truncate font-medium" title={displayText(p.displayName || p.name)}>
                      {displayText(p.displayName || p.name)}
                    </div>
                    <div className="truncate font-mono text-[11px] text-subtle">{p.name}</div>
                  </div>
                ),
              },
              ...(showClusters
                ? [
                    {
                      key: 'cluster',
                      label: 'Cluster',
                      sortable: true,
                      filterable: true,
                      getFilterValue: (p: FitProfile) => p.cluster,
                      render: (p: FitProfile) => (
                        <span className="block max-w-[12rem] truncate font-mono text-xs text-muted-foreground" title={p.cluster}>
                          {p.cluster}
                        </span>
                      ),
                    },
                  ]
                : []),
              {
                key: 'namespace',
                label: 'Namespace',
                sortable: true,
                filterable: true,
                getFilterValue: (p) => p.namespace,
                render: (p) => <span className="font-mono text-xs text-muted-foreground">{p.namespace}</span>,
              },
              {
                key: 'strategy',
                label: 'Strategy',
                sortable: true,
                filterable: true,
                getFilterValue: (p) => p.strategy,
                render: (p) => <Pill className="font-mono font-normal">{displayText(p.strategy)}</Pill>,
              },
              {
                key: 'description',
                label: 'Description',
                sortable: false,
                render: (p) => (
                  <span className="block max-w-[24rem] truncate text-muted-foreground" title={p.description || undefined}>
                    {displayText(p.description)}
                  </span>
                ),
              },
              {
                key: 'workloads',
                label: 'Usage',
                sortable: true,
                render: (p) => (
                  <span className="whitespace-nowrap font-mono text-xs" title="Workloads that use it, of those this key can see">
                    {pluralCount(p.workloads, 'workload')}
                  </span>
                ),
              },
              {
                key: 'status',
                label: 'Status',
                sortable: true,
                render: (p) => <StatusBadge profile={p} />,
              },
            ] as TableColumn<FitProfile>[]}
            searchPlaceholder="Search fit profiles by name, strategy, description..."
            defaultSort={{ key: 'name', direction: 'asc' }}
            onRowClick={(p) =>
              navigate(`/clusters/${encodeURIComponent(p.cluster)}/namespaces/${encodeURIComponent(p.namespace)}/fit-profiles/${encodeURIComponent(p.name)}`)
            }
          />
        )}
      </PageBody>
    </>
  );
}
