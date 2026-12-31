import type { ReactNode } from 'react';
import { AlertCircle } from 'lucide-react';

/** Renders children only when the current costs could be read; otherwise explains why not. */
export function OpenCostGate({ ready, loading, problem, children }: { ready: boolean; loading: boolean; problem?: string; children: ReactNode }) {
  if (!ready && loading) {
    return <p className="py-6 text-center text-[13px] text-subtle">Checking OpenCost…</p>;
  }
  if (ready) return <>{children}</>;
  return (
    <div role="status" className="flex items-start gap-3 rounded-md border border-warn/30 bg-warn/10 px-4 py-3 text-[13px]">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-warn" />
      <div className="min-w-0">
        <h3 className="font-semibold text-warn">OpenCost Integration Required</h3>
        <p className="mt-1 text-foreground [overflow-wrap:anywhere]">{problem}</p>
        <p className="mt-1 text-muted-foreground">The resource and cost panels need OpenCost; the savings explorer does not.</p>
      </div>
    </div>
  );
}
