import type { HTMLAttributes, ReactNode } from 'react';
import { Link } from 'react-router';
import { useSelectedClusters, useServer } from '@/lib/server';
import { cn } from '@/lib/utils';
import type { Tone } from '@/lib/format';
import { ClusterNotes } from './ClusterNotes';
import { ClusterSwitch } from './ClusterSwitch';

const PILL_TONES: Record<Tone | 'hpa' | 'keda' | 'vpa', string> = {
  good: 'border-good/30 bg-good/10 text-good',
  warn: 'border-warn/30 bg-warn/10 text-warn',
  bad: 'border-bad/30 bg-bad/10 text-bad',
  info: 'border-info/30 bg-info/10 text-info',
  neutral: 'border-border bg-muted text-muted-foreground',
  hpa: 'border-hpa/30 bg-hpa/10 text-hpa',
  keda: 'border-keda/30 bg-keda/10 text-keda',
  vpa: 'border-vpa/30 bg-vpa/10 text-vpa',
};

export type PillTone = keyof typeof PILL_TONES;

/** A small tinted status badge. */
export function Pill({ tone = 'neutral', className, ...props }: HTMLAttributes<HTMLSpanElement> & { tone?: PillTone }) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded border px-1.5 py-0.5 text-xs font-medium leading-4 [&_svg]:size-3 [&_svg]:shrink-0',
        PILL_TONES[tone],
        className,
      )}
      {...props}
    />
  );
}

export interface Crumb {
  label: ReactNode;
  to?: string;
}

/** For pages that only know the cluster Sartor runs in. */
function OwnCluster() {
  const { info, showClusters } = useServer();
  if (!info || !showClusters) return null;
  return (
    <Pill title={`This page only shows ${info.cluster}, the cluster Sartor runs in`} className="max-w-[16rem]">
      <span className="truncate">Only {info.cluster}</span>
    </Pill>
  );
}

function SwitchedNotes() {
  const [selected] = useSelectedClusters();
  return <ClusterNotes clusters={selected} />;
}

/** The 56px page bar: breadcrumb (the last crumb is the page title), optional chips, the clusters the page is about and actions. */
export function PageHeader({
  crumbs,
  description,
  actions,
  clusters,
  children,
}: {
  crumbs: Crumb[];
  /** `switch` when the page follows the cluster switch, `own` when it only has the cluster Sartor runs in. */
  clusters?: 'switch' | 'own';
  description?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  const last = crumbs.length - 1;
  return (
    <>
      <header className="sticky top-0 z-30 flex min-h-14 shrink-0 items-center gap-x-3 gap-y-2 border-b max-sm:flex-wrap max-sm:py-2 border-border bg-background/95 px-5 backdrop-blur supports-[backdrop-filter]:bg-background/80">
        <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 text-sm">
          {crumbs.map((crumb, i) => (
            <span key={i} className={cn('flex min-w-0 items-center gap-2', i < last && 'shrink-0')}>
              {i > 0 && <span aria-hidden className="text-line">/</span>}
              {i === last ? (
                <h1 className="truncate font-medium text-foreground">{crumb.label}</h1>
              ) : crumb.to ? (
                <Link to={crumb.to} className="whitespace-nowrap text-subtle hover:text-foreground">
                  {crumb.label}
                </Link>
              ) : (
                <span className="whitespace-nowrap text-subtle">{crumb.label}</span>
              )}
            </span>
          ))}
        </nav>
        {description && <p className="hidden min-w-0 truncate text-xs text-subtle xl:block">{description}</p>}
        {children}
        {(actions || clusters) && (
          <div className="ml-auto flex max-w-full items-center justify-end gap-2 text-xs max-sm:flex-wrap sm:shrink-0">
            {actions}
            {clusters === 'switch' && <ClusterSwitch />}
            {clusters === 'own' && <OwnCluster />}
          </div>
        )}
      </header>
      {clusters === 'switch' && <SwitchedNotes />}
    </>
  );
}

export function PageBody({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('space-y-4 p-5', className)} {...props} />;
}

/** A small label above a value or a group. */
export function Eyebrow({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('text-xs font-medium text-muted-foreground', className)} {...props} />;
}

export function Skeleton({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div aria-hidden className={cn('animate-pulse rounded bg-muted', className)} {...props} />;
}

/** One cell of a KPI strip: label, a large mono value with an optional delta, and a detail line. */
export function StatTile({
  label,
  value,
  delta,
  detail,
  title,
  loading,
  className,
}: {
  label: ReactNode;
  value: ReactNode;
  delta?: ReactNode;
  detail?: ReactNode;
  title?: string;
  loading?: boolean;
  className?: string;
}) {
  return (
    <div className={cn('min-w-0 flex-1 px-5 py-3', className)} title={title}>
      <Eyebrow className="truncate">{label}</Eyebrow>
      {loading ? (
        <>
          <Skeleton className="mt-2 h-6 w-24" />
          <Skeleton className="mt-1.5 h-3 w-32" />
        </>
      ) : (
        <>
          <div className="mt-1 flex items-baseline gap-2 whitespace-nowrap">
            <span className="truncate font-mono text-xl tabular-nums text-foreground">{value}</span>
            {delta}
          </div>
          {detail !== undefined && <div className="truncate whitespace-nowrap font-mono text-xs text-muted-foreground">{detail}</div>}
        </>
      )}
    </div>
  );
}

/** A horizontal strip of StatTiles separated by rules. */
export function StatStrip({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn('flex flex-wrap divide-x divide-border border-b border-border bg-panel [&>*]:min-w-[11rem]', className)}
      {...props}
    />
  );
}

export function PageLoading({ label = 'Loading…' }: { label?: string }) {
  return (
    <div role="status" aria-label={label} className="space-y-3 p-5">
      <Skeleton className="h-8 w-64" />
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
      </div>
      {Array.from({ length: 6 }, (_, i) => (
        <Skeleton key={i} className="h-9" />
      ))}
      <span className="sr-only">{label}</span>
    </div>
  );
}

export function EmptyState({ icon, title, children }: { icon?: ReactNode; title: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border px-6 py-12 text-center">
      {icon && <div className="text-subtle [&_svg]:size-10">{icon}</div>}
      <p className="text-sm font-medium text-foreground">{title}</p>
      {children && <div className="max-w-md text-xs text-muted-foreground">{children}</div>}
    </div>
  );
}

/** A label/value row for detail panels. */
export function Field({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-border/60 py-2 last:border-0">
      <dt className="shrink-0 text-xs text-subtle">{label}</dt>
      <dd className="min-w-0 truncate text-right text-13 font-medium text-foreground">{children}</dd>
    </div>
  );
}
