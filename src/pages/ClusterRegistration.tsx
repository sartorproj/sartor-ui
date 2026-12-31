import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle } from 'lucide-react';
import { flushSync } from 'react-dom';
import { Link, useParams } from 'react-router';
import { CodeBlock } from '@/components/CopyButton';
import { Section } from '@/components/detail/primitives';
import { errorMessage } from '@/components/detail/usageQueries';
import { SelectField, TextField } from '@/components/FormField';
import { Page } from '@/components/Page';
import { State } from '@/components/State';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { BadRequestError } from '@/lib/api';
import { acceptsAgents, mayAddClusters, mayRenewTokens } from '@/lib/access';
import { useServer } from '@/lib/server';
import { apiV2 } from '@/lib/v2/api';
import { isProblem, isUnavailable, type Schemas } from '@/lib/v2/client';

type Registration = Schemas['ClusterRegistration'];

const LIFETIMES = [
  { value: '60', label: '1 hour' },
  { value: '480', label: '8 hours' },
  { value: '1440', label: '1 day' },
  { value: '10080', label: '7 days' },
];

const SOURCES = [
  { value: 'auto', label: 'Automatic: in the cluster if there are metrics' },
  { value: 'agent', label: 'In the cluster, read by its agent' },
  { value: 'central', label: 'Central, as set in the Atelier' },
];

function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 10_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/** The token and what to run. The server never shows them again, so nothing but this page has them. */
export function RegistrationResult({ registration: r, onAnother }: { registration: Registration; onAnother?: () => void }) {
  const expired = Date.parse(r.tokenExpiresAt) <= useNow();
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);
  // Browsers keep a page they leave, and would show the token again on the way back.
  const [left, setLeft] = useState(false);
  useEffect(() => {
    const leave = () => flushSync(() => setLeft(true));
    const back = (event: PageTransitionEvent) => event.persisted && window.location.reload();
    window.addEventListener('pagehide', leave);
    window.addEventListener('pageshow', back);
    return () => {
      window.removeEventListener('pagehide', leave);
      window.removeEventListener('pageshow', back);
    };
  }, []);
  if (left) return null;
  const until = new Date(r.tokenExpiresAt).toLocaleString();
  return (
    <>
      <div role="alert" className="flex items-start gap-2 rounded-lg border border-warn/30 bg-warn/10 px-5 py-3 text-[13px] text-warn">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        <p className="min-w-0 [overflow-wrap:anywhere]">
          {expired ? (
            <>The token expired on {until}. If the agent hasn&apos;t connected, get another one.</>
          ) : (
            <>Copy this now: the token is shown only once. It works for one agent, until {until}. Whoever has it can connect as this cluster.</>
          )}
        </p>
      </div>
      {!expired && (
        <Section title={`Connect ${r.cluster}`} description="Run this in the new cluster, in this order.">
          {r.servers.length === 0 && (
            <p className="mb-4 text-[13px] text-warn">
              The server doesn&apos;t know its own address, so the last command has example addresses. Replace them with one that the agent can reach.
            </p>
          )}
          <ol className="space-y-5">
            {r.commands.map((c, i) => (
              <li key={i}>
                <p className="mb-1.5 text-[13px] [overflow-wrap:anywhere]">
                  {i + 1}. {c.description}
                </p>
                <CodeBlock text={c.command} what={`command ${i + 1}`} />
              </li>
            ))}
          </ol>
          <details className="mt-5 text-xs text-muted-foreground">
            <summary className="cursor-pointer select-none hover:text-foreground">Install it in another way</summary>
            <div className="mt-3 space-y-3">
              <p>
                Pass these as <code className="rounded bg-muted px-1 font-mono text-foreground">agent.token</code> and{' '}
                <code className="rounded bg-muted px-1 font-mono text-foreground">agent.caHash</code> in the Helm chart, or store them in a Secret.
              </p>
              <div>
                <p className="mb-1.5">The token</p>
                <CodeBlock text={r.token} what="the token" />
              </div>
              <div>
                <p className="mb-1.5">The hash of the server&apos;s certificate authority, which the agent checks</p>
                <CodeBlock text={r.caHash} what="the hash" />
              </div>
              {r.servers.length > 0 && <p className="[overflow-wrap:anywhere]">The server: {r.servers.join(', ')}</p>}
            </div>
          </details>
        </Section>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {expired && onAnother && <Button onClick={onAnother}>Get another token</Button>}
        <Button asChild variant="outline">
          <Link to="/clusters">Go to the clusters</Link>
        </Button>
        {!expired && <span className="text-xs text-subtle">The cluster is listed as connected once its agent is there.</span>}
      </div>
    </>
  );
}

function NotHere({ title, children }: { title: string; children: string }) {
  return (
    <State kind="forbidden" title={title}>
      {children}{' '}
      <Link to="/clusters" className="text-primary hover:underline">
        Clusters
      </Link>
    </State>
  );
}

const TooOld = () => (
  <State kind="outdated" title="This Sartor server is too old for this">
    Update the server, or use <code className="rounded bg-muted px-1 font-mono text-foreground">server clusters</code> on the command line.
  </State>
);

function useRegistration<T>(request: (input: T) => Promise<Registration>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: request,
    // The answer has the token, so it goes when the page does.
    gcTime: 0,
    onSuccess: () => client.invalidateQueries({ queryKey: ['v2', 'clusters'] }),
  });
}

function NewClusterForm() {
  const [name, setName] = useState('');
  const [metricsSource, setMetricsSource] = useState('auto');
  const [metricsLabel, setMetricsLabel] = useState('');
  const [minutes, setMinutes] = useState('60');
  const [checked, setChecked] = useState(false);
  const [renew, setRenew] = useState(false);
  const create = useRegistration(apiV2.createCluster);
  const cluster = name.trim();
  // The only other text is the label, which the server takes as it is.
  const refused = create.error instanceof BadRequestError && create.variables?.name === cluster ? errorMessage(create.error) : undefined;

  if (renew && create.data) return <TokenForm cluster={create.data.cluster} />;
  if (create.data) return <RegistrationResult registration={create.data} onAnother={() => setRenew(true)} />;
  if (isUnavailable(create.error)) return <TooOld />;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setChecked(true);
    if (!cluster || create.isPending) return;
    create.mutate({
      name: cluster,
      metricsSource: metricsSource as Schemas['MetricsSource'],
      ...(metricsSource !== 'agent' && metricsLabel.trim() && { metricsLabel: metricsLabel.trim() }),
      tokenMinutes: Number(minutes),
    });
  };
  return (
    <form onSubmit={submit} noValidate>
      <Section title="New cluster" description="An agent in the cluster sends its workloads to this server.">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <TextField label="Name" value={name} onChange={setName} error={checked && !cluster ? 'The cluster needs a name' : refused} placeholder="production-west" hint="Lower case letters, digits, - and . It can't be changed later." />
          <SelectField label="Usage metrics" value={metricsSource} onChange={setMetricsSource} options={SOURCES} />
          {metricsSource !== 'agent' && <TextField label="Cluster label in the central metrics" value={metricsLabel} onChange={setMetricsLabel} placeholder={cluster || 'Same as the name'} hint="Only when the metrics call the cluster something else" />}
          <SelectField label="The token works for" value={minutes} onChange={setMinutes} options={LIFETIMES} />
        </div>
        {create.error && !(create.error instanceof BadRequestError) && (
          <p role="alert" className="mt-4 text-[13px] text-bad [overflow-wrap:anywhere]">
            Could not add the cluster: {errorMessage(create.error)}
            {isProblem(create.error, 'cluster_exists') && (
              <>
                {' '}
                <Link to={`/clusters/${encodeURIComponent(create.variables!.name)}/bootstrap-token`} className="text-primary hover:underline">
                  Get a new token for it
                </Link>
              </>
            )}
          </p>
        )}
        <div className="mt-5 flex flex-wrap gap-2">
          <Button type="submit" disabled={create.isPending}>
            {create.isPending ? 'Adding…' : 'Add cluster'}
          </Button>
          <Button asChild variant="ghost">
            <Link to="/clusters">Cancel</Link>
          </Button>
        </div>
      </Section>
    </form>
  );
}

function TokenForm({ cluster }: { cluster: string }) {
  const [minutes, setMinutes] = useState('60');
  const [replaces, setReplaces] = useState(false);
  const create = useRegistration((input: Schemas['NewBootstrapToken']) => apiV2.createBootstrapToken(cluster, input));
  if (create.data) return <RegistrationResult registration={create.data} onAnother={() => create.reset()} />;
  if (isUnavailable(create.error)) return <TooOld />;
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!create.isPending) create.mutate({ replaces, tokenMinutes: Number(minutes) });
      }}
    >
      <Section title={`New token for ${cluster}`} description="For an agent whose token has expired, or that has to register again.">
        <div className="max-w-md space-y-4">
          <SelectField label="The token works for" value={minutes} onChange={setMinutes} options={LIFETIMES} />
          <div className="flex items-start gap-2.5">
            <Switch id="token-replaces" checked={replaces} onCheckedChange={setReplaces} aria-describedby="token-replaces-note" />
            <div>
              <Label htmlFor="token-replaces" className="text-[13px]">
                The cluster was built again
              </Label>
              <p id="token-replaces-note" className="mt-1 text-xs text-muted-foreground">
                Another cluster may then take the place of the one that has this name now.
              </p>
            </div>
          </div>
        </div>
        {create.error && (
          <p role="alert" className="mt-4 text-[13px] text-bad [overflow-wrap:anywhere]">
            Could not create the token: {errorMessage(create.error)}
          </p>
        )}
        <div className="mt-5 flex flex-wrap gap-2">
          <Button type="submit" disabled={create.isPending}>
            {create.isPending ? 'Creating…' : 'Create token'}
          </Button>
          <Button asChild variant="ghost">
            <Link to="/clusters">Cancel</Link>
          </Button>
        </div>
      </Section>
    </form>
  );
}

const NO_AGENTS = 'It has no certificate authority for them. The documentation of the server says how to set it up.';

export function NewCluster() {
  const { info } = useServer();
  return (
    <Page title="Add a cluster" crumbs={[{ label: 'Clusters', to: '/clusters' }]}>
      {!acceptsAgents(info) ? (
        <NotHere title="Agents can't connect to this server">{NO_AGENTS}</NotHere>
      ) : mayAddClusters(info) ? (
        <NewClusterForm />
      ) : (
        <NotHere title="Clusters can't be added here">This UI, or its API key, may not do it. The page of the clusters shows how the API and the command line do it.</NotHere>
      )}
    </Page>
  );
}

export function NewBootstrapToken() {
  const { cluster = '' } = useParams();
  const { info } = useServer();
  return (
    <Page title="New token" crumbs={[{ label: 'Clusters', to: '/clusters' }, { label: cluster }]}>
      {!acceptsAgents(info) ? (
        <NotHere title="Agents can't connect to this server">{NO_AGENTS}</NotHere>
      ) : mayRenewTokens(info, cluster) ? (
        <TokenForm key={cluster} cluster={cluster} />
      ) : (
        <NotHere title="Tokens can't be created here">This UI, or its API key, may not do it. The page of the clusters shows how the API and the command line do it.</NotHere>
      )}
    </Page>
  );
}
