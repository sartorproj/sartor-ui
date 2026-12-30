import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { apiClient } from '../lib/api';
import type { FitProfile } from '../lib/api';
import { Sparkles, CheckCircle, XCircle } from 'lucide-react';
import { DataTable, type TableColumn } from '../components/DataTable';
import { EmptyState, PageBody, PageHeader, PageLoading, Pill } from '@/components/ops';
import { displayText, pluralCount } from '@/lib/format';

export default function FitProfiles() {
  const navigate = useNavigate();
  const { data: fitProfiles, isLoading } = useQuery<FitProfile[]>({
    queryKey: ['fitprofiles'],
    queryFn: () => apiClient.listFitProfiles(),
    refetchInterval: 30000,
  });

  const header = (
    <PageHeader
      clusters="own"
      crumbs={[{ label: 'Fit Profiles' }]}
      description="Manage optimization profiles with strategy-specific configurations"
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

  const getStatusBadge = (profile: FitProfile) => {
    const isValid = profile.status?.conditions?.some(c => c.type === 'Ready' && c.status === 'True') || 
                   (profile.status?.parametersValid && profile.status?.strategyValid);
    
    if (isValid) {
      return (
        <Pill tone="good">
          <CheckCircle />
          Valid
        </Pill>
      );
    }
    return (
      <Pill tone="bad">
        <XCircle />
        Invalid
      </Pill>
    );
  };

  return (
    <>
      {header}
      <PageBody>
      {fitProfiles && fitProfiles.length === 0 ? (
        <EmptyState icon={<Sparkles />} title="No Fit Profiles Found">
          Create a Fit Profile to define custom optimization strategies
        </EmptyState>
      ) : (
        <DataTable
          data={fitProfiles || []}
          columns={[
            {
              key: 'metadata.name',
              label: 'Name',
              sortable: true,
              render: (p) => (
                <div className="max-w-[18rem] min-w-0">
                  <div className="truncate font-medium" title={displayText(p.spec.displayName || p.metadata.name)}>
                    {displayText(p.spec.displayName || p.metadata.name)}
                  </div>
                  <div className="truncate font-mono text-[11px] text-subtle">{p.metadata.name}</div>
                </div>
              ),
            },
            {
              key: 'metadata.namespace',
              label: 'Namespace',
              sortable: true,
              filterable: true,
              getFilterValue: (p) => p.metadata.namespace,
              render: (p) => <span className="font-mono text-xs text-muted-foreground">{p.metadata.namespace}</span>,
            },
            {
              key: 'spec.strategy',
              label: 'Strategy',
              sortable: true,
              filterable: true,
              getFilterValue: (p) => p.spec.strategy,
              render: (p) => (
                <Pill className="font-mono font-normal">{displayText(p.spec.strategy)}</Pill>
              ),
            },
            {
              key: 'spec.description',
              label: 'Description',
              sortable: false,
              render: (p) => (
                <span className="block max-w-[24rem] truncate text-muted-foreground" title={p.spec.description || undefined}>
                  {displayText(p.spec.description)}
                </span>
              ),
            },
            {
              key: 'status.usageCount',
              label: 'Usage',
              sortable: true,
              render: (p) => (
                <span className="whitespace-nowrap font-mono text-xs">
                  {pluralCount(p.status?.usageCount, 'Tailoring')}
                </span>
              ),
            },
            {
              key: 'status',
              label: 'Status',
              sortable: true,
              render: (p) => getStatusBadge(p),
            },
          ] as TableColumn<FitProfile>[]}
          searchPlaceholder="Search fit profiles by name, strategy, description..."
          defaultSort={{ key: 'metadata.name', direction: 'asc' }}
          onRowClick={(p) => navigate(`/fitprofiles/${p.metadata.namespace}/${p.metadata.name}`)}
        />
      )}
      </PageBody>
    </>
  );
}
