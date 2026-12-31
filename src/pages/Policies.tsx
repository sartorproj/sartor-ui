import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Plus } from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import { ApiCalls } from '@/components/ApiCall';
import { ApiProblem, NeedsDatabase } from '@/components/ApiProblem';
import { DataTable, type TableColumn } from '@/components/DataTable';
import { Page } from '@/components/Page';
import { Pill } from '@/components/ops';
import { Loading, State } from '@/components/State';
import { Button } from '@/components/ui/button';
import { keepsPolicies, mayWritePolicies } from '@/lib/access';
import type { ApiRequest } from '@/lib/apiCall';
import { actorText } from '@/lib/changePhase';
import { DASH, formatCount, pluralCount } from '@/lib/format';
import { guardrailConflicts, modeText, policyValues, scopeText, type GuardrailConflict, type Policy } from '@/lib/policies';
import { useServer } from '@/lib/server';
import { settingLabel } from '@/lib/sizing';
import { policiesQuery, policyPresetsQuery } from '@/lib/v2/queries';

const EXAMPLE: ApiRequest = {
  method: 'PUT',
  create: true,
  path: '/policies/keep-it-safe',
  body: { priority: 100, mode: 'recommend', scope: { include: [{ namespaces: ['shop', 'team-*'] }] }, guardrails: { minMemory: '64Mi', maxChangePercent: 50 } },
};

const CONFLICTS_SHOWN = 5;

function Conflicts({ conflicts }: { conflicts: GuardrailConflict[] }) {
  if (conflicts.length === 0) return null;
  const name = (p: Policy) => (
    <Link to={`/policies/${encodeURIComponent(p.name)}`} className="font-medium text-foreground underline underline-offset-2">
      {p.name}
    </Link>
  );
  return (
    <div role="status" className="rounded-lg border border-warn/30 bg-warn/10 px-5 py-3 text-[13px]">
      <p className="flex items-center gap-2 font-medium text-warn">
        <AlertTriangle className="h-4 w-4 shrink-0" /> Guardrails that contradict each other
      </p>
      <ul className="mt-1.5 space-y-1 pl-6 text-muted-foreground [overflow-wrap:anywhere]">
        {conflicts.slice(0, CONFLICTS_SHOWN).map((c) => (
          <li key={`${c.low.name} ${c.high.name} ${c.resource}`}>
            {name(c.low)} wants at least {c.min} {c.resource}, {name(c.high)} at most {c.max}. A workload that both match gets no pull request.
          </li>
        ))}
        {conflicts.length > CONFLICTS_SHOWN && <li>And {formatCount(conflicts.length - CONFLICTS_SHOWN)} more.</li>}
      </ul>
    </div>
  );
}

type PolicyRow = Policy & { appliesTo: string; sets: string[] };

const columns: TableColumn<PolicyRow>[] = [
  { key: 'priority', label: 'Priority', sortable: true, className: 'text-right [&>div]:justify-end', render: (p) => <span className="font-mono tabular-nums">{p.priority}</span> },
  {
    key: 'name',
    label: 'Policy',
    sortable: true,
    render: (p) => (
      <div className="flex min-w-0 max-w-[18rem] flex-col">
        <span className="flex min-w-0 items-center gap-2">
          <Link to={`/policies/${encodeURIComponent(p.name)}`} onClick={(e) => e.stopPropagation()} className="truncate font-medium text-foreground hover:underline" title={p.name}>
            {p.name}
          </Link>
          {!p.enabled && <Pill>Off</Pill>}
        </span>
        {p.description && (
          <span className="truncate text-xs text-subtle" title={p.description}>
            {p.description}
          </span>
        )}
      </div>
    ),
  },
  {
    key: 'appliesTo',
    label: 'Applies to',
    render: (p) => (
      <span className="line-clamp-2 min-w-[12rem] max-w-[24rem] [overflow-wrap:anywhere]" title={p.appliesTo}>
        {p.appliesTo}
      </span>
    ),
  },
  {
    key: 'matching',
    label: 'Workloads',
    sortable: true,
    className: 'text-right [&>div]:justify-end',
    render: (p) => (
      <span className={`font-mono tabular-nums ${p.matching === 0 ? 'text-warn' : ''}`} title={p.enabled ? undefined : 'How many it would apply to if it was enabled'}>
        {p.matching === undefined ? DASH : formatCount(p.matching)}
      </span>
    ),
  },
  { key: 'mode', label: 'Pull requests', sortable: true, render: (p) => (p.mode ? <Pill tone={p.mode === 'write' ? 'good' : 'warn'}>{modeText(p.mode)}</Pill> : <span className="whitespace-nowrap text-subtle">{modeText(p.mode)}</span>) },
  {
    key: 'sets',
    label: 'Sets',
    render: (p) => (
      <span className="line-clamp-2 min-w-[10rem] max-w-[20rem] text-muted-foreground" title={p.sets.join(', ')}>
        {p.sets.join(', ') || 'Nothing else'}
      </span>
    ),
  },
  {
    key: 'updatedAt',
    label: 'Changed',
    sortable: true,
    render: (p) => (
      <div className="max-w-[14rem] text-muted-foreground">
        <div className="whitespace-nowrap">{new Date(p.updatedAt).toLocaleDateString()}</div>
        <div className="truncate text-xs text-subtle" title={actorText(p.updatedBy)}>
          {actorText(p.updatedBy)}
        </div>
      </div>
    ),
  },
];

export default function Policies() {
  const navigate = useNavigate();
  const { info } = useServer();
  const noDatabase = !!info && !keepsPolicies(info);
  const { data, error, refetch } = useQuery({ ...policiesQuery(), enabled: !noDatabase });
  const { data: presets } = useQuery({ ...policyPresetsQuery(), enabled: !noDatabase });
  const mayWrite = mayWritePolicies(info);

  const conflicts = data ? guardrailConflicts(data.items, presets?.items ?? []) : [];
  const offCount = data ? data.items.filter((p) => !p.enabled).length : 0;
  const sentence = noDatabase
    ? 'Policies need a database.'
    : !data
      ? undefined
      : data.items.length === 0
        ? 'No policies yet.'
        : [
            `${formatCount(data.items.length)} ${data.items.length === 1 ? 'policy' : 'policies'}`,
            offCount > 0 && `${offCount} off`,
            conflicts.length > 0 && pluralCount(conflicts.length, 'guardrail conflict'),
          ]
            .filter(Boolean)
            .join(', ') + '. Highest priority wins.';

  let body;
  if (noDatabase) body = <NeedsDatabase what="policies" />;
  else if (!data) body = error ? <ApiProblem error={error} what="the policies" onRetry={refetch} /> : <Loading what="the policies" />;
  else {
    const rows = data.items.map((p): PolicyRow => {
      const values = policyValues(p, presets?.items ?? []);
      return { ...p, appliesTo: scopeText(p.scope), sets: [...values.guardrails, ...values.settings].map((v) => settingLabel(v.name)) };
    });
    body = (
      <>
        {info?.caller.clusters && <p className="text-xs text-subtle">The API key is limited to {info.caller.clusters.join(', ')}, so only policies that can apply there are listed.</p>}
        <Conflicts conflicts={conflicts} />
        {rows.length === 0 ? (
          <State kind="empty" title="No policies yet">
            Every workload gets its settings from its Tailoring, its override and the Atelier. A policy sets them for many workloads at once.
          </State>
        ) : (
          <DataTable data={rows} columns={columns} searchPlaceholder="Search policies..." defaultSort={{ key: 'priority', direction: 'desc' }} onRowClick={(p) => navigate(`/policies/${encodeURIComponent(p.name)}`)} />
        )}
        {!mayWrite && <ApiCalls title="Create a policy" role="admin" calls={[{ title: 'Creates the policy keep-it-safe:', request: EXAMPLE }]} />}
      </>
    );
  }

  return (
    <Page
      title="Policies"
      sentence={sentence}
      actions={
        data &&
        mayWrite && (
          <Button asChild size="sm">
            <Link to="/new-policy">
              <Plus /> New policy
            </Link>
          </Button>
        )
      }
    >
      {body}
    </Page>
  );
}
