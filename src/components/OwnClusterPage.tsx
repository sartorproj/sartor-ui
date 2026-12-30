import type { ReactNode } from 'react';
import { KeyRound } from 'lucide-react';
import { useServer } from '@/lib/server';
import { EmptyState, PageBody, PageHeader } from './ops';

/** A page that still uses the API v1, which answers nothing to keys that are limited to some clusters. */
export function OwnClusterPage({ title, children }: { title: string; children: ReactNode }) {
  const { v1 } = useServer();
  if (v1) return children;
  return (
    <>
      <PageHeader crumbs={[{ label: title }]} />
      <PageBody>
        <EmptyState icon={<KeyRound />} title="This page needs an API key for all clusters">
          The key of this UI is limited to some clusters.
        </EmptyState>
      </PageBody>
    </>
  );
}
