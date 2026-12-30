import { Link } from 'react-router';
import { SearchX } from 'lucide-react';
import { EmptyState, PageBody, PageHeader } from '@/components/ops';

export default function NotFound() {
  return (
    <>
      <PageHeader crumbs={[{ label: 'Not found' }]} />
      <PageBody>
        <EmptyState icon={<SearchX />} title="There is no such page">
          <Link to="/" className="text-primary hover:underline">
            Go to the overview
          </Link>
        </EmptyState>
      </PageBody>
    </>
  );
}
