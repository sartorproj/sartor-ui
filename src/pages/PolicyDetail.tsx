import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Trash2 } from 'lucide-react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { ApiCalls } from '@/components/ApiCall';
import { ApiProblem } from '@/components/ApiProblem';
import { Section } from '@/components/detail/primitives';
import { errorMessage } from '@/components/detail/usageQueries';
import { PageBody, PageHeader, PageLoading, Pill } from '@/components/ops';
import { Overruled } from '@/components/policies/Overruled';
import { PolicyPreview } from '@/components/policies/PolicyPreview';
import { Button } from '@/components/ui/button';
import { mayChangePolicy, mayWritePolicies } from '@/lib/access';
import { actorText } from '@/lib/changePhase';
import { inputOf, modeText, policyValues, selectorText, type Policy } from '@/lib/policies';
import { useServer } from '@/lib/server';
import { settingLabel, settingValue } from '@/lib/sizing';
import { apiV2 } from '@/lib/v2/api';
import { etagOf, isMissing, isOutdated } from '@/lib/v2/client';
import { policiesQuery, policyPresetsQuery, policyQuery } from '@/lib/v2/queries';

function Values({ rows, none }: { rows: Array<{ name: string; value: unknown; fromPreset: boolean }>; none: string }) {
  if (rows.length === 0) return <p className="text-[13px] text-muted-foreground">{none}</p>;
  return (
    <dl className="divide-y divide-border/60 text-[13px]">
      {rows.map((r) => (
        <div key={r.name} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-1.5">
          <dt className="text-muted-foreground">{settingLabel(r.name)}</dt>
          <dd className="min-w-0 font-mono text-[12.5px] [overflow-wrap:anywhere]">
            {settingValue(r.name, r.value)}
            {r.fromPreset && <span className="ml-2 font-sans text-xs text-subtle">from the preset</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Asks before the policy is deleted, with what that changes. */
function DeletePolicy({ policy, onCancel }: { policy: Policy; onCancel: () => void }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const preview = useQuery({ queryKey: ['v2', 'policy-deletion', policy.name, policy.revision], queryFn: () => apiV2.previewPolicy(policy.name), gcTime: 0, retry: false });
  const remove = useMutation({
    mutationFn: () => apiV2.deletePolicy(policy.name, policy),
    onSuccess: () => {
      for (const key of ['policies', 'effective-settings']) client.invalidateQueries({ queryKey: ['v2', key] });
      navigate('/policies');
    },
  });
  const outdated = remove.error && isOutdated(remove.error);
  return (
    <Section id="delete-policy" title={`Delete ${policy.name}?`} description="It can't be brought back.">
      <div className="space-y-3">
        {preview.data ? <PolicyPreview preview={preview.data} deleting /> : !preview.error && <p role="status" className="text-[13px] text-muted-foreground">Loading which workloads change…</p>}
        {preview.error && (
          <p role="alert" className="text-[13px] text-bad [overflow-wrap:anywhere]">
            Could not load which workloads change, so it can&apos;t be deleted: {errorMessage(preview.error)}
          </p>
        )}
        {remove.error && (
          <p role="alert" className="text-[13px] text-bad [overflow-wrap:anywhere]">
            {isMissing(remove.error) ? 'Somebody else deleted it already.' : outdated ? 'Somebody changed the policy after you opened it, so it was not deleted.' : `Could not delete the policy: ${errorMessage(remove.error)}`}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          {outdated ? (
            <Button
              variant="outline"
              onClick={() => {
                client.invalidateQueries({ queryKey: ['v2', 'policy', policy.name] });
                onCancel();
              }}
            >
              Show it as it is now
            </Button>
          ) : (
            <Button variant="destructive" disabled={!preview.data || remove.isPending} onClick={() => remove.mutate()}>
              {remove.isPending ? 'Deleting…' : 'Delete policy'}
            </Button>
          )}
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        </div>
      </div>
    </Section>
  );
}

function Rows({ title, rows }: { title: string; rows: string[] }) {
  return (
    <div>
      <p className="text-xs text-subtle">{title}</p>
      <ul className="mt-1 space-y-1 text-[13px] [overflow-wrap:anywhere]">
        {rows.map((row, i) => (
          <li key={i}>{row}</li>
        ))}
      </ul>
    </div>
  );
}

const when = (time: string) => new Date(time).toLocaleString();

export default function PolicyDetail() {
  const { policy: name = '' } = useParams();
  const { info } = useServer();
  const location = useLocation();
  const navigate = useNavigate();
  const { data: policy, error, refetch } = useQuery({ ...policyQuery(name), refetchInterval: 60_000 });
  const { data: presets } = useQuery(policyPresetsQuery());
  const { data: policies } = useQuery(policiesQuery());
  const state = (location.state ?? {}) as { saved?: boolean; deleting?: boolean };
  const crumbs = [{ label: 'Policies', to: '/policies' }, { label: name }];

  if (!policy || isMissing(error)) {
    return (
      <>
        <PageHeader crumbs={crumbs} />
        {error ? (
          <PageBody>
            <ApiProblem error={error} what="the policy" missing={`There is no policy ${name}`} onRetry={refetch} />
          </PageBody>
        ) : (
          <PageLoading label="Loading policy" />
        )}
      </>
    );
  }

  const values = policyValues(policy, presets?.items ?? []);
  const hidden = [policy.scope.otherClusters && 'clusters', policy.scope.otherNamespaces && 'namespaces'].filter(Boolean).join(' and ');
  const mayChange = mayChangePolicy(info, policy);
  const path = `/policies/${encodeURIComponent(policy.name)}`;
  const setDeleting = (deleting: boolean) => navigate(location.pathname, { replace: true, state: { deleting } });
  return (
    <>
      <PageHeader
        crumbs={crumbs}
        actions={
          mayChange && (
            <>
              <Button asChild variant="outline" size="sm">
                <Link to={`${path}/edit`}>
                  <Pencil /> Edit
                </Link>
              </Button>
              <Button variant="outline" size="sm" disabled={state.deleting} onClick={() => setDeleting(true)}>
                <Trash2 /> Delete
              </Button>
            </>
          )
        }
      />
      <PageBody>
        {state.saved && (
          <p role="status" className="rounded-lg border border-good/30 bg-good/10 px-5 py-2.5 text-[13px] text-good">
            Saved. The workloads get the new settings with their next analysis, which starts within a few minutes.
          </p>
        )}
        {state.deleting && mayChange && <DeletePolicy key={policy.revision} policy={policy} onCancel={() => setDeleting(false)} />}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[12.5px] text-muted-foreground">
          <Pill tone={policy.enabled ? 'good' : 'neutral'}>{policy.enabled ? 'Enabled' : 'Off'}</Pill>
          <span>
            priority <span className="font-mono text-foreground">{policy.priority}</span>
          </span>
          <Pill tone={policy.mode === 'write' ? 'good' : policy.mode ? 'warn' : 'neutral'}>{policy.mode ? modeText(policy.mode) : 'Leaves pull requests to others'}</Pill>
          {policy.preset && (
            <span className="[overflow-wrap:anywhere]">
              preset <span className="font-mono text-foreground">{policy.preset}</span>
            </span>
          )}
          <span className="text-subtle [overflow-wrap:anywhere]" title={`Created by ${actorText(policy.createdBy)} on ${when(policy.createdAt)}`}>
            changed by {actorText(policy.updatedBy)} on {when(policy.updatedAt)}
          </span>
        </div>
        <Overruled policy={policy} others={policies?.items ?? []} />
        {policy.description && <p className="max-w-3xl whitespace-pre-line text-[13px] [overflow-wrap:anywhere]">{policy.description}</p>}
        <Section title="Workloads">
          <div className="space-y-3">
            <Rows title="Applies to" rows={policy.scope.include?.map(selectorText) ?? ['Every workload']} />
            {policy.scope.exclude && <Rows title="Except" rows={policy.scope.exclude.map(selectorText)} />}
            {(hidden || (mayWritePolicies(info) && !mayChange)) && (
              <p className="text-xs text-muted-foreground">
                The policy {hidden ? `also names ${hidden}` : 'can also apply to clusters'} that the API key isn&apos;t for.{mayWritePolicies(info) && ' Only a key for all of its clusters can change it.'}
              </p>
            )}
          </div>
        </Section>
        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
          <Section title="Guardrails" description="They apply with those of all other matching policies.">
            <Values rows={values.guardrails} none="This policy has no guardrails." />
          </Section>
          <Section title="Settings" description="They apply where no higher priority, override or Tailoring sets them.">
            <Values rows={values.settings} none="This policy sets nothing." />
          </Section>
        </div>
        {!mayWritePolicies(info) && !hidden && (
          <ApiCalls
            title="Change or delete this policy"
            role="admin"
            calls={[
              { title: 'Shows which workloads get other settings, without saving anything:', request: { method: 'POST', path: '/policies:preview', body: { name: policy.name, policy: inputOf(policy) } } },
              { title: 'Replaces the policy, unless somebody changed it since this page was loaded:', request: { method: 'PUT', path, etag: etagOf(policy), body: inputOf(policy) } },
              { title: 'Deletes the policy:', request: { method: 'DELETE', path, etag: etagOf(policy) } },
            ]}
          />
        )}
      </PageBody>
    </>
  );
}
