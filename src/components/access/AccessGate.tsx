import type { ReactNode } from 'react';
import { Lock } from 'lucide-react';
import { ApiProblem, NeedsDatabase } from '@/components/ApiProblem';
import { EmptyState } from '@/components/ops';
import { keepsAccess, keepsAudit, isPerson, knowsGrants, mayManageAccess, mayReadAudit } from '@/lib/access';
import { EndpointUnavailableError } from '@/lib/api';
import { useServer } from '@/lib/server';

const PAGES = {
  access: { what: 'the access rules', keeps: keepsAccess, may: mayManageAccess, needs: 'the role admin for all clusters' },
  people: { what: 'the people', keeps: keepsAccess, may: mayManageAccess, needs: 'the role admin for all clusters' },
  groups: { what: 'the groups', keeps: keepsAccess, may: mayManageAccess, needs: 'the role admin for all clusters' },
  audit: { what: 'the audit log', keeps: keepsAudit, may: mayReadAudit, needs: 'the role admin' },
};

/** Shows the page to those who may see it, and says why it isn't there to the others. */
export function AccessGate({ page, children }: { page: keyof typeof PAGES; children: ReactNode }) {
  const { info } = useServer();
  const { what, keeps, may, needs } = PAGES[page];
  if (!info) return null;
  if (!knowsGrants(info)) return <ApiProblem error={new EndpointUnavailableError()} what={what} />;
  if (!keeps(info)) return <NeedsDatabase what={what} />;
  if (may(info)) return children;
  return (
    <EmptyState icon={<Lock />} title={`You may not see ${what}`}>
      {info.caller.authenticated
        ? `That needs ${needs}. ${isPerson(info) ? 'Your access rules give you less.' : 'This UI, or its API key, has less.'}`
        : `That needs an API key with ${needs}, and this server has no API keys yet. "server keys create" makes one.`}
    </EmptyState>
  );
}
