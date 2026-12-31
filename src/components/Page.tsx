import type { HTMLAttributes, ReactNode } from 'react';
import { Link, NavLink } from 'react-router';
import { cn } from '@/lib/utils';
import type { Crumb } from './ops';

export interface PageTab {
  to: string;
  label: string;
  count?: number;
  /** For the tab at the address of the page itself, which all others start with. */
  end?: boolean;
}

/** Tabs that are addresses. For tabs within a page use `ui/tabs`. */
export function PageTabs({ label, tabs }: { label: string; tabs: PageTab[] }) {
  return (
    <nav aria-label={label} className="flex gap-1 overflow-x-auto border-b border-border px-4 sm:px-6">
      {tabs.map(({ to, label, count, end }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          className={({ isActive }) =>
            cn(
              '-mb-px flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-2.5 py-2 font-medium focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring pointer-coarse:min-h-11',
              isActive ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
            )
          }
        >
          {label}
          {count !== undefined && <span className="rounded-full bg-muted px-1.5 text-xs text-muted-foreground">{count}</span>}
        </NavLink>
      ))}
    </nav>
  );
}

/**
 * The frame of a page: where it is, what it is called, one sentence about what it shows now, the
 * actions and the tabs. Each page has exactly one, also while it loads or fails.
 */
export function Page({
  title,
  sentence,
  crumbs = [],
  actions,
  tabs,
  children,
}: {
  title: string;
  /** What is the case now, not what the page is for: "2 alerts, 1 connection. Everything else works." */
  sentence?: ReactNode;
  /** The pages above this one, from the top. */
  crumbs?: Crumb[];
  actions?: ReactNode;
  tabs?: ReactNode;
  children: ReactNode;
}) {
  return (
    <>
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 px-4 pb-4 pt-4 sm:px-6">
        <div className="min-w-0 max-w-full">
          {crumbs.length > 0 && (
            <nav aria-label="Breadcrumb" className="mb-1 text-13 text-muted-foreground">
              <ol className="flex flex-wrap items-center gap-x-1.5">
                {crumbs.map(({ label, to }, i) => (
                  <li key={i} className="flex min-w-0 items-center gap-1.5">
                    {to ? (
                      <Link to={to} className="truncate text-primary hover:underline">
                        {label}
                      </Link>
                    ) : (
                      <span className="truncate">{label}</span>
                    )}
                    <span aria-hidden>/</span>
                  </li>
                ))}
              </ol>
            </nav>
          )}
          <h1 className="text-title font-semibold tracking-tight text-balance [overflow-wrap:anywhere]">{title}</h1>
          {sentence && <div className="mt-1 max-w-[75ch] text-muted-foreground">{sentence}</div>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </header>
      {tabs}
      <div className={cn('grid grid-cols-[minmax(0,1fr)] gap-4 px-4 pb-8 sm:px-6', tabs && 'pt-4')}>{children}</div>
    </>
  );
}

/** One subject of a page. `note` is a short remark or a link at the right of the title. */
export function Panel({
  title,
  note,
  flush = false,
  className,
  children,
  ...props
}: Omit<HTMLAttributes<HTMLElement>, 'title'> & {
  title?: string;
  note?: ReactNode;
  /** For rows, tables and timelines, which go to the edge. */
  flush?: boolean;
}) {
  return (
    <section aria-label={title} className={cn('min-w-0 rounded-lg border border-border bg-panel', className)} {...props}>
      {title && (
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3">
          <h2 className="text-sm font-semibold">{title}</h2>
          {note && <div className="text-13 text-muted-foreground">{note}</div>}
        </div>
      )}
      <div className={cn(!flush && 'px-4 pb-4', !flush && !title && 'pt-4')}>{children}</div>
    </section>
  );
}

export interface Fact {
  label: string;
  value: ReactNode;
  /** A word about the value, as "fits" or "too low". */
  note?: ReactNode;
}

/** What is known about one thing: in a line above a page, or as rows in a panel beside it. */
export function Facts({ facts, layout = 'line' }: { facts: Fact[]; layout?: 'line' | 'rows' }) {
  if (layout === 'rows') {
    return (
      <dl>
        {facts.map(({ label, value, note }) => (
          <div key={label} className="flex flex-wrap justify-between gap-x-4 border-t border-border px-4 py-2">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="text-right font-medium [overflow-wrap:anywhere]">
              {value} {note && <span className="font-normal text-muted-foreground">{note}</span>}
            </dd>
          </div>
        ))}
      </dl>
    );
  }
  return (
    <dl className="flex flex-wrap gap-x-8 gap-y-3">
      {facts.map(({ label, value, note }) => (
        <div key={label} className="min-w-24">
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="font-medium [overflow-wrap:anywhere]">
            {value} {note && <span className="font-normal text-muted-foreground">{note}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** An old and a new value. */
export function ValueChange({ from, to }: { from: string; to: string }) {
  return (
    <span className="whitespace-nowrap font-mono text-13 tabular-nums">
      <span className="sr-only">from </span>
      <del className="text-muted-foreground">{from}</del>
      <span className="font-sans"> to </span>
      <ins className="font-semibold no-underline">{to}</ins>
    </span>
  );
}
