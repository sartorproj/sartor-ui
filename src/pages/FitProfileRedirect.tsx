import { Navigate, useParams } from 'react-router';
import { PageHeader, PageLoading } from '@/components/ops';
import { withClusters } from '@/lib/paths';
import { useSelectedClusters, useServer } from '@/lib/server';

/** Leads from the old address of a Fit Profile to the one in the cluster Sartor runs in. */
export default function FitProfileRedirect() {
  const { namespace = '', name = '' } = useParams<{ namespace: string; name: string }>();
  const { info } = useServer();
  const [selected] = useSelectedClusters();
  if (!info) {
    return (
      <>
        <PageHeader crumbs={[{ label: 'Fit Profiles', to: '/fitprofiles' }, { label: name }]} />
        <PageLoading label="Loading Fit Profile" />
      </>
    );
  }
  const path = `/clusters/${encodeURIComponent(info.cluster)}/namespaces/${encodeURIComponent(namespace)}/fit-profiles/${encodeURIComponent(name)}`;
  return <Navigate to={withClusters(path, selected)} replace />;
}
