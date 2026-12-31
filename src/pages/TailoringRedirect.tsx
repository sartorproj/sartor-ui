import { useQuery } from '@tanstack/react-query';
import { Link, Navigate, useParams } from 'react-router';
import { SearchX } from 'lucide-react';
import { ErrorNote } from '@/components/AnalyticsNotes';
import { EmptyState, PageBody, PageHeader, PageLoading } from '@/components/ops';
import { withClusters, workloadPath } from '@/lib/paths';
import { useSelectedClusters } from '@/lib/server';
import { apiV2 } from '@/lib/v2/api';
import { retryUnlessFinal, type Schemas } from '@/lib/v2/client';

/** The workloads that a Tailoring of this name is for; several only when clusters have one of the same name. */
async function workloadsOfTailoring(namespace: string, name: string, cluster?: string): Promise<Schemas['Workload'][]> {
  const clusters = cluster ? [cluster] : [];
  const is = (t?: Schemas['TailoringRef']) => t?.namespace === namespace && t.name === name;
  const { items } = await apiV2.listWorkloads({ clusters, search: name });
  const found = items.filter((w) => is(w.tailoring));
  if (found.length > 0) return found;
  // The search only knows the first Tailoring of a workload.
  return (await apiV2.listWorkloads({ clusters })).items.filter((w) => w.otherTailorings?.some(is));
}

/** Leads from the address of a Tailoring to the page of its workload. */
export default function TailoringRedirect() {
  const { cluster, namespace = '', name = '' } = useParams<{ cluster?: string; namespace: string; name: string }>();
  const [selected] = useSelectedClusters();
  const { data, error, refetch } = useQuery({
    queryKey: ['v2', 'tailoring-workload', cluster, namespace, name],
    queryFn: () => workloadsOfTailoring(namespace, name, cluster),
    retry: retryUnlessFinal,
  });
  if (data?.length === 1) return <Navigate to={withClusters(workloadPath(data[0]), selected)} replace />;

  const back = withClusters('/tailorings', selected);
  return (
    <>
      <PageHeader crumbs={[{ label: 'Tailorings', to: back }, { label: name }]} />
      {!data && !error ? (
        <PageLoading label="Loading Tailoring" />
      ) : (
        <PageBody>
          {!data ? (
            <ErrorNote error={error} onRetry={refetch} what="the Tailoring" />
          ) : data.length === 0 ? (
            <EmptyState icon={<SearchX />} title="Tailoring Not Found">
              <p className="[overflow-wrap:anywhere]">
                There is no Tailoring {namespace}/{name}
                {cluster && ` for a workload in ${cluster}`}.
              </p>
              <Link to={back} className="mt-3 inline-block text-primary hover:underline">
                Back to Tailorings
              </Link>
            </EmptyState>
          ) : (
            <EmptyState icon={<SearchX />} title="Several clusters have this Tailoring">
              <ul className="mt-2 space-y-1">
                {data.map((w) => (
                  <li key={workloadPath(w)}>
                    <Link to={withClusters(workloadPath(w), selected)} className="font-mono text-primary hover:underline [overflow-wrap:anywhere]">
                      {w.cluster}
                    </Link>
                  </li>
                ))}
              </ul>
            </EmptyState>
          )}
        </PageBody>
      )}
    </>
  );
}
