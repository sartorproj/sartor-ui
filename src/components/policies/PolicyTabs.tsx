import { Link } from 'react-router';
import { withClusters } from '@/lib/paths';
import { useSelectedClusters } from '@/lib/server';
import { cn } from '@/lib/utils';

const TABS = [
  { path: '/policies', label: 'Policies' },
  { path: '/overrides', label: 'Overrides' },
];

export function PolicyTabs({ active }: { active: '/policies' | '/overrides' }) {
  const [selected] = useSelectedClusters();
  return (
    <nav aria-label="Policies and overrides" className="inline-flex overflow-hidden rounded-md border border-border text-[12px]">
      {TABS.map((tab, i) => (
        <Link
          key={tab.path}
          to={withClusters(tab.path, selected)}
          aria-current={tab.path === active ? 'page' : undefined}
          className={cn('px-3 py-1 transition-colors', i > 0 && 'border-l border-border', tab.path === active ? 'bg-accent text-foreground' : 'text-subtle hover:text-foreground')}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
