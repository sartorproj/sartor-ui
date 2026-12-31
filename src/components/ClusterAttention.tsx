import { formatDistance } from 'date-fns';
import { Link } from 'react-router';
import { Section } from '@/components/detail/primitives';
import { mayRenewTokens } from '@/lib/access';
import { agentState, collectorNotes, shellWord, tokenNote } from '@/lib/agent';
import type { ClusterView } from '@/lib/clusters';
import { useServer } from '@/lib/server';
import { ApiCalls } from './ApiCall';

const code = 'rounded bg-muted px-1 font-mono text-foreground [overflow-wrap:anywhere]';

/** Whether the agent of a cluster has something to say besides its state. */
const needsAttention = ({ agent }: ClusterView) =>
  !!agent && (agent.state !== 'connected' || agent.problems.length > 0 || agent.missingCollectors.length > 0);

/** What is wrong with the agents and what helps. */
export function ClusterAttention({ clusters, now }: { clusters: ClusterView[]; now: number }) {
  const { info } = useServer();
  const shown = clusters.filter(needsAttention);
  if (shown.length === 0) return null;
  return (
    <Section bodyClassName="p-0" title="Agents to look at" description="The agent sends what is in a cluster to this server.">
      <ul className="divide-y divide-border">
        {shown.map(({ name, agent }) => (
          agent && (
            <li key={name} className="flex flex-col gap-1.5 px-5 py-3 text-xs">
              <div className="font-medium [overflow-wrap:anywhere]">{name}</div>
              {agent.state !== 'connected' && <p className="text-muted-foreground">{agentState(agent).hint}</p>}
              {tokenNote(agent, now) && (
                <p className="text-muted-foreground">
                  {tokenNote(agent, now)}{' '}
                  {mayRenewTokens(info, name) ? (
                    <Link to={`/clusters/${encodeURIComponent(name)}/bootstrap-token`} className="text-primary hover:underline">
                      create a token
                    </Link>
                  ) : (
                    <code className={code}>server clusters token {shellWord(name)}</code>
                  )}
                </p>
              )}
              {agent.problems.map((p) => (
                <p key={p.code} className="text-warn [overflow-wrap:anywhere]">
                  {p.message}{' '}
                  <span className="text-subtle" title={new Date(p.lastAt).toLocaleString()}>
                    {formatDistance(new Date(p.lastAt), now, { addSuffix: true })}
                    {p.count > 1 && `, ${p.count} times`}
                  </span>
                </p>
              ))}
              {agent.missingCollectors.length > 0 && (
                <div className="text-muted-foreground">
                  The agent can&apos;t read everything:
                  <ul className="mt-1 list-disc pl-4 [overflow-wrap:anywhere]">
                    {collectorNotes(agent).map((note) => (
                      <li key={note}>{note}</li>
                    ))}
                  </ul>
                </div>
              )}
            </li>
          )
        ))}
      </ul>
    </Section>
  );
}

/** How clusters are added where this UI may not do it. */
export function AddCluster() {
  return (
    <>
      <ApiCalls
        title="Add a cluster"
        role="admin"
        calls={[
          { title: 'Adds the cluster. The answer has the token and the commands for the agent, and is shown only once:', request: { method: 'POST', path: '/clusters', body: { name: 'NAME' } } },
          { title: 'Gets another token when the first one has expired:', request: { method: 'POST', path: '/clusters/NAME/bootstrap-tokens', body: { tokenMinutes: 60 } } },
        ]}
      />
      <details className="text-xs text-muted-foreground">
        <summary className="cursor-pointer select-none hover:text-foreground">Add a cluster on the command line</summary>
        <p className="mt-2">Run these where the Sartor server runs, with its database URL set. The second one prints a token for the agent.</p>
        <pre className="mt-2 overflow-x-auto rounded border border-border bg-panel p-3 font-mono text-foreground">{'server clusters create NAME\nserver clusters token NAME'}</pre>
      </details>
    </>
  );
}
