import { Database, SearchX, ServerCog } from 'lucide-react';
import { isMissing, isProblem, isUnavailable } from '@/lib/v2/client';
import { ErrorNote } from './AnalyticsNotes';
import { EmptyState } from './ops';

/** Why a page has nothing to show, and what helps. */
export function ApiProblem({ error, what, missing, onRetry }: { error: unknown; /** "the policies" */ what: string; /** Said when it isn't there. */ missing?: string; onRetry?: () => void }) {
  if (isProblem(error, 'database_required')) return <NeedsDatabase what={what} />;
  if (isUnavailable(error)) {
    return (
      <EmptyState icon={<ServerCog />} title="This Sartor server is too old for this page">
        It can&apos;t show {what} yet. Update the server to the release of this UI.
      </EmptyState>
    );
  }
  if (missing && isMissing(error)) {
    return (
      <EmptyState icon={<SearchX />} title={missing}>
        It was removed, or the API key doesn&apos;t allow it.
      </EmptyState>
    );
  }
  return <ErrorNote error={error} what={what} onRetry={onRetry} />;
}

export function NeedsDatabase({ what }: { what: string }) {
  return (
    <EmptyState icon={<Database />} title="This needs a database">
      The server keeps {what} in PostgreSQL, and it has none. Set <code className="rounded bg-muted px-1 font-mono text-foreground">SARTOR_DATABASE_URL</code> for the server.
    </EmptyState>
  );
}
