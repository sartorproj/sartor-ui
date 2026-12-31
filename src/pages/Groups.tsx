import { useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { UsersRound } from 'lucide-react';
import { AccessGate } from '@/components/access/AccessGate';
import { ScimNotices, ScimProviders } from '@/components/access/ScimProviders';
import { ApiProblem } from '@/components/ApiProblem';
import { Section } from '@/components/detail/primitives';
import { errorMessage } from '@/components/detail/usageQueries';
import { TextField } from '@/components/FormField';
import { EmptyState, PageBody, PageHeader, PageLoading, Pill } from '@/components/ops';
import { Button } from '@/components/ui/button';
import { useServer } from '@/lib/server';
import { providerName } from '@/lib/session';
import { useSettled } from '@/lib/useSettled';
import { groupsQuery } from '@/lib/v2/queries';

function List() {
  const { signIn } = useServer();
  const [search, setSearch] = useState('');
  const settled = useSettled(search.trim());
  const { data, error, refetch, hasNextPage, fetchNextPage, isFetchingNextPage, isFetchNextPageError } = useInfiniteQuery(groupsQuery(settled));
  const groups = data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <Section title="Groups" description="An access rule for a group counts for everybody in it.">
      <div className="mb-3 max-w-sm">
        <TextField label="Search" value={search} onChange={setSearch} placeholder="Name, or its id at the identity provider" />
      </div>
      {!data ? (
        error ? (
          <ApiProblem error={error} what="the groups" onRetry={refetch} />
        ) : (
          <PageLoading label="Loading groups" />
        )
      ) : groups.length === 0 ? (
        <EmptyState icon={<UsersRound />} title={settled ? `No group matches ${settled}` : 'No groups have been sent yet'} />
      ) : (
        <>
          <ul aria-label="Groups">
            {groups.map((g) => (
              <li key={g.id} className="border-t border-border/60 py-3 text-[13px] first:border-t-0 [overflow-wrap:anywhere]">
                <p className="font-medium">
                  {g.name}
                  {g.adminGroup && (
                    <Pill tone="warn" className="ml-2" title="The settings of the server always give it the role admin">
                      Always admin
                    </Pill>
                  )}
                </p>
                <p className="text-xs text-muted-foreground">
                  {g.members === 1 ? '1 active person' : `${g.members} active people`} · {providerName(signIn?.providers, g.provider)}
                </p>
                <p className="text-xs text-subtle">
                  Id {g.id}
                  {g.externalId && ` · at the identity provider ${g.externalId}`}
                </p>
              </li>
            ))}
          </ul>
          {isFetchNextPageError && (
            <p role="alert" className="text-[13px] text-bad">
              Could not load more: {errorMessage(error)}
            </p>
          )}
          {hasNextPage && (
            <Button variant="outline" disabled={isFetchingNextPage} onClick={() => fetchNextPage()}>
              {isFetchingNextPage ? 'Loading…' : 'Load more'}
            </Button>
          )}
        </>
      )}
    </Section>
  );
}

export default function Groups() {
  const { signIn } = useServer();
  return (
    <>
      <PageHeader crumbs={[{ label: 'Access rules', to: '/access' }, { label: 'Groups' }]} />
      <PageBody>
        <AccessGate page="groups">
          {signIn?.providers.some((p) => p.scim) ? (
            <>
              <ScimNotices linkToRules />
              <ScimProviders />
              <List />
            </>
          ) : (
            <EmptyState icon={<UsersRound />} title="No identity provider sends its groups to this server" />
          )}
        </AccessGate>
      </PageBody>
    </>
  );
}
