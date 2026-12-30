import { Link, useLocation } from 'react-router';
import { LayoutDashboard, Scissors, Settings, Sparkles, FileCode, DollarSign, BarChart3, Radar, Server } from 'lucide-react';
import { withClusters } from '@/lib/paths';
import { useSelectedClusters, useServer } from '@/lib/server';
import { ThemeToggle } from './ThemeToggle';

interface LayoutProps {
  children: React.ReactNode;
}

interface NavItem {
  path: string;
  label: string;
  icon: typeof Server;
  description: string;
  /** Uses the API v1, so not for keys that are limited to some clusters. */
  v1?: boolean;
}

const navItems: NavItem[] = [
  { path: '/', label: 'Overview', icon: LayoutDashboard, description: 'Requests, usage and system status' },
  { path: '/clusters', label: 'Clusters', icon: Server, description: 'State and savings of each cluster' },
  { path: '/tailorings', label: 'Tailorings', icon: Scissors, description: 'Workload optimizations' },
  { path: '/discovery', label: 'Discovery', icon: Radar, description: 'What every workload of the cluster could save', v1: true },
  { path: '/fitprofiles', label: 'Fit Profiles', icon: Sparkles, description: 'Optimization strategies', v1: true },
  { path: '/analytics', label: 'Analytics', icon: BarChart3, description: 'Right-sizing savings and resource metrics' },
  { path: '/costs', label: 'Cost Analysis', icon: DollarSign, description: 'OpenCost cost visibility', v1: true },
  { path: '/generator', label: 'YAML Generator', icon: FileCode, description: 'Generate FitProfile & Tailoring YAML', v1: true },
  { path: '/atelier', label: 'Atelier', icon: Settings, description: 'Global configuration', v1: true },
];

function SartorMark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
      <circle cx="6" cy="6" r="3" />
      <circle cx="6" cy="18" r="3" />
      <path d="M20 4 8.1 15.9M14.5 14.5 20 20M8.1 8.1 12 12" />
    </svg>
  );
}

export default function Layout({ children }: LayoutProps) {
  const location = useLocation();
  const { info, showClusters, v1 } = useServer();
  const [selected] = useSelectedClusters();
  // The page of a workload is at /clusters/…, but belongs to the Tailorings.
  const section = /^\/clusters\/./.test(location.pathname) ? '/tailorings' : location.pathname;
  const isActive = (path: string) => (path === '/' ? section === '/' : section.startsWith(path));
  const items = navItems.filter((item) => (item.path !== '/clusters' || (info && showClusters)) && (!item.v1 || v1 || !info));

  return (
    <div className="min-h-screen bg-background text-foreground">
      <nav
        aria-label="Main"
        className="fixed inset-y-0 left-0 z-50 flex w-14 flex-col items-center gap-1 border-r border-border bg-panel py-3"
      >
        <Link
          to={withClusters('/', selected)}
          aria-label="Sartor"
          title="Sartor resource optimizer"
          className="mb-3 grid h-9 w-9 place-items-center rounded-lg bg-gradient-to-br from-emerald-400 to-sky-500 text-zinc-950"
        >
          <SartorMark className="h-5 w-5" />
        </Link>
        {items.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.path);
          return (
            <Link
              key={item.path}
              to={withClusters(item.path, selected)}
              aria-label={item.label}
              aria-current={active ? 'page' : undefined}
              className={`group relative grid h-9 w-9 place-items-center rounded-md transition-colors ${
                active ? 'bg-accent text-foreground ring-1 ring-border' : 'text-subtle hover:bg-accent/60 hover:text-foreground'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span
                role="tooltip"
                className="pointer-events-none absolute left-full top-1/2 z-50 ml-2 -translate-y-1/2 whitespace-nowrap rounded-md border border-border bg-popover px-2 py-1 text-xs text-popover-foreground opacity-0 shadow-lg transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
              >
                <span className="font-medium">{item.label}</span>
                <span className="ml-2 text-subtle">{item.description}</span>
              </span>
            </Link>
          );
        })}
        <div className="mt-auto flex flex-col items-center gap-2">
          <ThemeToggle />
          {info && (
            <span className="max-w-[3.25rem] truncate font-mono text-[9px] text-subtle" title={`Sartor server ${info.version}`}>
              {info.version}
            </span>
          )}
        </div>
      </nav>
      <main className="min-w-0 pl-14">{children}</main>
    </div>
  );
}
