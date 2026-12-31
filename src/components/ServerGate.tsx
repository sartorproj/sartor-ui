import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Banner } from '@/components/Banner';
import { EndpointUnavailableError } from '@/lib/api';
import { seesNothing } from '@/lib/access';
import { useServer } from '@/lib/server';
import { ProblemError } from '@/lib/v2/client';
import { serverInfoQuery } from '@/lib/v2/queries';
import { Page, Panel } from './Page';
import { Loading, State } from './State';
import { Button } from './ui/button';

const code = 'whitespace-nowrap rounded bg-muted px-1 font-mono text-foreground';

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Why nothing can be shown, as a page of its own. */
export function ServerProblem({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const status = error instanceof ProblemError ? error.status : undefined;
  let body;
  if (error instanceof EndpointUnavailableError) {
    body = (
      <State kind="outdated" title="This Sartor server is too old for this UI">
        <p>
          The UI needs a server with the API v2, which came after v0.3.0. Update the server to the release of this UI, or use the UI of the server&apos;s release.
        </p>
      </State>
    );
  } else if (status === 401) {
    body = (
      <State kind="forbidden" title="The server asks for an API key">
        <p className="[overflow-wrap:anywhere]">{message(error)}</p>
        <p className="mt-1">
          The UI sends the key set in <code className={code}>SARTOR_API_KEY</code>. Create one with <code className={code}>server keys create</code>.
        </p>
      </State>
    );
  } else if (status === 403) {
    body = (
      <State kind="forbidden" title="This API key doesn't allow reading">
        <p className="[overflow-wrap:anywhere]">{message(error)}</p>
      </State>
    );
  } else {
    body = (
      <State
        kind="away"
        title={status === 503 ? 'The Sartor server is not available right now' : "The Sartor server doesn't answer"}
        action={onRetry && <Button onClick={onRetry}>Try now</Button>}
      >
        <p className="[overflow-wrap:anywhere]">{message(error)}</p>
        <p className="mt-1">This page tries again by itself.</p>
      </State>
    );
  }
  return (
    <Page title="Sartor">
      <Panel flush>{body}</Panel>
    </Page>
  );
}

/** Shows the page once the server answered, and what is wrong with the server. */
export function ServerGate({ children }: { children: ReactNode }) {
  const { data: info, error, refetch } = useQuery(serverInfoQuery());
  const { clusters, agentsUnavailable } = useServer();
  if (!info) return error ? <ServerProblem error={error} onRetry={() => refetch()} /> : <Page title="Sartor"><Loading what="the Sartor server" /></Page>;
  if (seesNothing(info)) return <ServerProblem error={new ProblemError(info.caller.clusters?.length === 0 ? "The key isn't for any cluster." : 'It has no role anywhere.', 403)} />;
  return (
    <>
      {error ? (
        <Banner tone="warn">The Sartor server doesn&apos;t answer, so what you see can be out of date: {message(error)}</Banner>
      ) : (
        info.database === 'unavailable' && (
          <Banner tone="warn">
            The server can&apos;t use its database. Changes and savings over time are missing until it is back{clusters.length > 1 ? ', in all clusters' : ''}.
            {agentsUnavailable && ' So are the state of the agents and clusters without a Tailoring.'}
          </Banner>
        )
      )}
      {!error && info.problems?.map(({ code, message }, i) => (
        <Banner key={`${code}-${i}`} tone="warn">
          {message || `The server reports the problem ${code}.`}
        </Banner>
      ))}
      {children}
    </>
  );
}
