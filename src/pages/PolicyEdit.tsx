import { useQuery } from '@tanstack/react-query';
import { Lock } from 'lucide-react';
import { Link, useParams } from 'react-router';
import { ApiProblem, NeedsDatabase } from '@/components/ApiProblem';
import { EmptyState, PageBody, PageHeader, PageLoading } from '@/components/ops';
import { PolicyForm } from '@/components/policies/PolicyForm';
import { keepsPolicies, mayChangePolicy, mayWritePolicies } from '@/lib/access';
import { useServer } from '@/lib/server';
import { policyQuery } from '@/lib/v2/queries';

function ReadOnly({ to, page }: { to: string; page: string }) {
  return (
    <EmptyState icon={<Lock />} title="Policies can't be changed here">
      This UI, or its API key, may only read them.{' '}
      <Link to={to} className="text-primary hover:underline">
        {page}
      </Link>{' '}
      shows how the API does it.
    </EmptyState>
  );
}

export function NewPolicy() {
  const { info } = useServer();
  return (
    <>
      <PageHeader crumbs={[{ label: 'Policies', to: '/policies' }, { label: 'New policy' }]} />
      <PageBody>{info && !keepsPolicies(info) ? <NeedsDatabase what="policies" /> : mayWritePolicies(info) ? <PolicyForm /> : <ReadOnly to="/policies" page="The list of the policies" />}</PageBody>
    </>
  );
}

export function EditPolicy() {
  const { policy: name = '' } = useParams();
  const { info } = useServer();
  // The form starts from what is there now, not from what this browser saw some time ago. After that nothing takes the
  // form away: saving says when somebody else changed or deleted the policy.
  const { data: policy, error, refetch, isFetchedAfterMount } = useQuery({ ...policyQuery(name), staleTime: 0, refetchOnWindowFocus: false, refetchOnReconnect: false });
  const path = `/policies/${encodeURIComponent(name)}`;
  return (
    <>
      <PageHeader crumbs={[{ label: 'Policies', to: '/policies' }, { label: name, to: path }, { label: 'Edit' }]} />
      {error ? (
        <PageBody>
          <ApiProblem error={error} what="the policy" missing={`There is no policy ${name}`} onRetry={refetch} />
        </PageBody>
      ) : !policy || !isFetchedAfterMount ? (
        <PageLoading label="Loading policy" />
      ) : (
        <PageBody>{mayChangePolicy(info, policy) ? <PolicyForm key={policy.name} policy={policy} /> : <ReadOnly to={path} page="The page of the policy" />}</PageBody>
      )}
    </>
  );
}
