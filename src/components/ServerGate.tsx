import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { CloudOff, KeyRound, ServerCog } from 'lucide-react';
import { Banner } from '@/components/Banner';
import { EndpointUnavailableError } from '@/lib/api';
import { mayManageAccess, seesNothing } from '@/lib/access';
import { useServer } from '@/lib/server';
import { isSignedOut } from '@/lib/session';
import { isProblem, ProblemError } from '@/lib/v2/client';
import { serverInfoQuery } from '@/lib/v2/queries';
import { NoAccess } from './sign-in/NoAccess';
import { EmptyState, PageBody, PageHeader, PageLoading } from './ops';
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
      <EmptyState icon={<ServerCog />} title="This Sartor server is too old for this UI">
        <p>
          The UI needs a server with the API v2, which came after v0.3.0. Update the server to the release of this UI, or use the UI of the server&apos;s release.
        </p>
      </EmptyState>
    );
  } else if (isSignedOut(error)) {
    // The next answer about the session leads to the page for signing in.
    return <Loading what="who is signed in" />;
  } else if (isProblem(error, 'several_credentials')) {
    return (
      <Page title="Sartor">
        <Panel flush>
          <State kind="off" title="The UI sends an API key although people sign in">
        <p className="[overflow-wrap:anywhere]">{message(error)}</p>
        <p className="mt-1">
          Set <code className={code}>SARTOR_SIGN_IN=true</code> for the container of the UI, so that everybody has their own rights.
        </p>
          </State>
        </Panel>
      </Page>
    );
  } else if (status === 401) {
    body = (
      <EmptyState icon={<KeyRound />} title="The server asks for an API key">
        <p className="[overflow-wrap:anywhere]">{message(error)}</p>
        <p className="mt-1">
          The UI sends the key set in <code className={code}>SARTOR_API_KEY</code>. Create one with <code className={code}>server keys create</code>.
        </p>
      </EmptyState>
    );
  } else if (status === 403) {
    body = (
      <EmptyState icon={<KeyRound />} title="This API key doesn't allow reading">
        <p className="[overflow-wrap:anywhere]">{message(error)}</p>
      </EmptyState>
    );
  } else {
    body = (
      <EmptyState icon={<CloudOff />} title={status === 503 ? 'The Sartor server is not available right now' : "The Sartor server doesn't answer"}>
        <p className="[overflow-wrap:anywhere]">{message(error)}</p>
        <p className="mt-1">This page tries again by itself.</p>
        {onRetry && (
          <Button variant="outline" size="sm" className="mt-3" onClick={onRetry}>
            Try now
          </Button>
        )}
      </EmptyState>
    );
  }
  return (
    <>
      <PageHeader crumbs={[{ label: 'Sartor' }]} />
      <PageBody>{body}</PageBody>
    </>
  );
}

/** Shows the page once the server answered, and what is wrong with the server. */
export function ServerGate({ children }: { children: ReactNode }) {
  const { data: info, error, refetch } = useQuery(serverInfoQuery());
  const { clusters, agentsUnavailable, signIn } = useServer();
  if (!info) return error ? <ServerProblem error={error} onRetry={() => refetch()} /> : <PageLoading label="Connecting to the Sartor server" />;
  if (info.caller.role === 'none') return <NoAccess caller={info.caller} />;
  if (seesNothing(info)) return <ServerProblem error={new ProblemError(info.caller.clusters?.length === 0 ? "The key isn't for any cluster." : 'It has no role anywhere.', 403)} />;
  const problems = error ? [] : (info.problems ?? []);
  const noAdmins = problems.filter((p) => p.code === 'adminGroupMissing');
  return (
    <>
      {noAdmins.map(({ message }, i) => (
        <Banner key={`admins-${i}`} tone="bad">
          <span className="font-medium">Nobody is admin through the admin group.</span> {message.replace(/\.?$/, '.')}
          {mayManageAccess(info) && signIn?.providers.some((p) => p.scim) && (
            <>
              {' '}
              <Link to="/groups" className="whitespace-nowrap underline underline-offset-2">
                Show the groups
              </Link>
            </>
          )}
        </Banner>
      ))}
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
      {info.caller.limited && (
        <Banner tone="warn">
          {info.caller.limited.message}
          {mayManageAccess(info) && (
            <>
              {' '}
              <Link to="/groups" className="whitespace-nowrap underline underline-offset-2">
                Show the groups
              </Link>
            </>
          )}
        </Banner>
      )}
      {info.caller.credential === 'recovery' && (
        <Banner tone="warn">
          You use the recovery key and are admin{info.caller.expiresAt && ` until ${new Date(info.caller.expiresAt).toLocaleTimeString(undefined, { timeStyle: 'short' })}`}. Give somebody the role admin with an <Link to="/access" className="underline underline-offset-2">access rule</Link>, sign out, and take the recovery key away from the server.
        </Banner>
      )}
      {problems.filter((p) => p.code !== 'adminGroupMissing').map(({ code, message }, i) => (
        <Banner key={`${code}-${i}`} tone="warn">
          {message || `The server reports the problem ${code}.`}
        </Banner>
      ))}
      {children}
    </>
  );
}
