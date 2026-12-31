import { Link, useLocation } from 'react-router';
import { Anchor, LayoutDashboard, Scissors, Settings, Sparkles, FileCode, DollarSign, BarChart3, GitPullRequest, Radar, ScrollText, Server, ShieldCheck, UserCog } from 'lucide-react';
import { acceptsAgents, keepsAccess, keepsAudit, mayManageAccess, mayReadAudit, mayReadNodes, nodeBlockersMissing } from '@/lib/access';
import { withClusters } from '@/lib/paths';
import { useSelectedClusters, useServer, type ServerState } from '@/lib/server';
import { PendingBadge } from './changes/PendingBadge';
import { UserMenu } from './sign-in/UserMenu';
import { ThemeToggle } from './ThemeToggle';

interface LayoutProps {
  children: React.ReactNode;
}

interface NavItem {
  path: string;
  label: string;
  icon: typeof Server;
  description: string;
  /** Only for those who can use it. */
  shown?: (server: ServerState) => boolean;
}

const navItems: NavItem[] = [
  { path: '/', label: 'Overview', icon: LayoutDashboard, description: 'Requests, usage and system status' },
  { path: '/clusters', label: 'Clusters', icon: Server, description: 'State and savings of each cluster', shown: ({ info, showClusters }) => !!info && (showClusters || (acceptsAgents(info) && !info.caller.clusters)) },
  { path: '/tailorings', label: 'Workloads', icon: Scissors, description: 'Workload optimizations' },
  { path: '/changes', label: 'Changes', icon: GitPullRequest, description: 'Pull requests and what became of them' },
  { path: '/policies', label: 'Policies', icon: ShieldCheck, description: 'Settings and limits for many workloads' },
  { path: '/discovery', label: 'Discovery', icon: Radar, description: 'What every workload of the clusters could save' },
  { path: '/node-blockers', label: 'Node blockers', icon: Anchor, description: 'What keeps nodes from being removed', shown: ({ info }) => !!info && nodeBlockersMissing(info) === undefined && mayReadNodes(info) },
  { path: '/fitprofiles', label: 'Fit Profiles', icon: Sparkles, description: 'Optimization strategies' },
  { path: '/analytics', label: 'Analytics', icon: BarChart3, description: 'Right-sizing savings and resource metrics' },
  { path: '/costs', label: 'Cost Analysis', icon: DollarSign, description: 'OpenCost cost visibility' },
  { path: '/generator', label: 'YAML Generator', icon: FileCode, description: 'Generate FitProfile & Tailoring YAML' },
  { path: '/atelier', label: 'Atelier', icon: Settings, description: 'Global configuration' },
  { path: '/access', label: 'Access rules', icon: UserCog, description: 'Who has which role, and where', shown: ({ info }) => mayManageAccess(info) && keepsAccess(info) },
  { path: '/audit', label: 'Audit log', icon: ScrollText, description: 'Who did what', shown: ({ info }) => mayReadAudit(info) && keepsAudit(info) },
];

/** The navigation item that a page belongs to, where its address starts with something else. */
function sectionOf(path: string): string {
  if (/^\/clusters\/[^/]+\/bootstrap-token$/.test(path) || path === '/new-cluster') return '/clusters';
  if (/^\/clusters\/./.test(path)) return '/tailorings';
  if (path === '/new-policy' || path === '/overrides') return '/policies';
  if (path === '/new-access-rule' || path === '/people' || path === '/groups') return '/access';
  return path;
}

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
  const server = useServer();
  const { info } = server;
  const [selected] = useSelectedClusters();
  const section = sectionOf(location.pathname);
  const isActive = (path: string) => (path === '/' ? section === '/' : section.startsWith(path));
  const items = navItems.filter((item) => !item.shown || item.shown(server));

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
              {item.path === '/changes' && <PendingBadge />}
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
          <UserMenu />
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
