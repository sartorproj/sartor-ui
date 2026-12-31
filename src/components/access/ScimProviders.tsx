import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle } from 'lucide-react';
import { Link } from 'react-router';
import { mayManageAccess } from '@/lib/access';
import { useServer } from '@/lib/server';
import { apiV2 } from '@/lib/v2/api';
import type { Schemas } from '@/lib/v2/client';
import { scimProvidersQuery } from '@/lib/v2/queries';
import { ApiProblem } from '../ApiProblem';
import { CopyButton } from '../CopyButton';
import { Section } from '../detail/primitives';
import { errorMessage } from '../detail/usageQueries';
import { PageLoading } from '../ops';
import { Button } from '../ui/button';

type Provider = Schemas['ScimProvider'];

function useScimProviders() {
  const { info, signIn } = useServer();
  const enabled = mayManageAccess(info) && !!signIn?.providers.some((p) => p.scim);
  const { data, error, refetch } = useQuery({ ...scimProvidersQuery(), enabled });
  // What was loaded before stays in the cache.
  return { data: enabled ? data : undefined, error, refetch };
}

function Limited({ provider: p }: { provider: Provider }) {
  const client = useQueryClient();
  const [asking, setAsking] = useState(false);
  const confirm = useMutation({
    mutationFn: () => apiV2.confirmScimSync(p.id),
    // It can change what everybody may do, also whoever is signed in here.
    onSettled: () => client.invalidateQueries({ queryKey: ['v2'] }),
  });
  return (
    <div role="status" className="flex items-start gap-2 rounded-lg border border-warn/30 bg-warn/10 px-5 py-3 text-[13px] text-warn">
      <AlertTriangle aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="min-w-0 space-y-2 [overflow-wrap:anywhere]">
        <p>
          The groups of {p.name} have given at most the role viewer since {new Date(p.limitedSince!).toLocaleString()}, because the database was restored from a backup. Somebody can be in a group again that they have left since.
        </p>
        {asking ? (
          <>
            <p>Has {p.name} sent all people and groups again since then? If not, first start that there. Afterwards all its groups give their full rights again.</p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" disabled={confirm.isPending} onClick={() => confirm.mutate()}>
                {confirm.isPending ? 'Confirming…' : 'Yes, everything was sent again'}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setAsking(false)}>
                Cancel
              </Button>
            </div>
          </>
        ) : (
          <Button variant="outline" size="sm" onClick={() => setAsking(true)} aria-label={`Give the groups of ${p.name} their full rights again`}>
            Give full rights again…
          </Button>
        )}
        {confirm.error && (
          <p role="alert" className="text-bad">
            Could not confirm it: {errorMessage(confirm.error)}
          </p>
        )}
      </div>
    </div>
  );
}

/** Warnings about SCIM providers that need an admin's attention. Nothing when there are none. */
export function ScimNotices({ linkToRules = false }: { linkToRules?: boolean }) {
  const { data } = useScimProviders();
  if (!data) return null;
  return (
    <>
      {data.items.map(
        (p) =>
          p.adminGroupProblem && (
            <div key={`${p.id}-admin`} role="alert" className="flex items-start gap-2 rounded-lg border border-bad/30 bg-bad/10 px-5 py-3 text-[13px] text-bad">
              <AlertTriangle aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
              <p className="min-w-0 [overflow-wrap:anywhere]">
                <span className="font-medium">{p.name}:</span> {p.adminGroupProblem.message}
              </p>
            </div>
          ),
      )}
      {data.items.filter((p) => p.limitedSince).map((p) => <Limited key={`${p.id}-limited`} provider={p} />)}
      {data.items.map(
        (p) =>
          p.groupRulesWithoutEffect > 0 && (
            <div key={`${p.id}-rules`} role="status" className="flex items-start gap-2 rounded-lg border border-warn/30 bg-warn/10 px-5 py-3 text-[13px] text-warn">
              <AlertTriangle aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
              <p className="min-w-0 [overflow-wrap:anywhere]">
                {p.groupRulesWithoutEffect === 1 ? '1 access rule' : `${p.groupRulesWithoutEffect} access rules`} for groups of {p.name} {p.groupRulesWithoutEffect === 1 ? 'has' : 'have'} no effect, because {p.name} now sends its groups by itself. Replace {p.groupRulesWithoutEffect === 1 ? 'it' : 'them'} with rules for the groups it sends.
                {linkToRules && (
                  <>
                    {' '}
                    <Link to="/access" className="font-medium underline">
                      Open access rules
                    </Link>
                  </>
                )}
              </p>
            </div>
          ),
      )}
    </>
  );
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The identity providers that send people and groups by themselves, and where they have to send them. */
export function ScimProviders() {
  const { data, error, refetch } = useScimProviders();
  return (
    <Section title="Identity providers" description="They send people and groups to this server, and tell it when somebody leaves.">
      {!data ? (
        error ? (
          <ApiProblem error={error} what="the identity providers" onRetry={refetch} />
        ) : (
          <PageLoading label="Loading identity providers" />
        )
      ) : (
        <ul aria-label="Identity providers">
          {data.items.map((p) => (
            <li key={p.id} className="space-y-1 border-t border-border/60 py-3 text-[13px] first:border-t-0 first:pt-0 last:pb-0 [overflow-wrap:anywhere]">
              <p className="font-medium">{p.name}</p>
              <p className="text-xs text-muted-foreground">
                {count(p.users, 'person', 'people')} · {count(p.groups, 'group', 'groups')} · {p.lastRequestAt ? `last request ${new Date(p.lastRequestAt).toLocaleString()}` : 'has never sent anything'}
              </p>
              <div className="flex flex-wrap items-center gap-2 text-xs text-subtle">
                <span className="min-w-0">
                  Address to enter there: <code className="text-foreground">{p.baseUrl}</code>
                </span>
                <CopyButton text={p.baseUrl} what={`the address for ${p.name}`} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
