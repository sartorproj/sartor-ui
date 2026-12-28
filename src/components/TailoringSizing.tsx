import { AlertTriangle } from 'lucide-react';
import type { TailoringSummary } from '@/lib/api';
import { sizingSummary } from '@/lib/provisioning';
import { Pill } from './ops';

/** The Sizing cell: too much, too little or right, with the OOM kills and throttling behind it. */
export function SizingCell({ tailoring }: { tailoring: TailoringSummary }) {
  const s = sizingSummary(tailoring);
  if (!s) return <span className="text-subtle">-</span>;
  return (
    <div className="space-y-1">
      <Pill tone={s.badge.tone}>{s.badge.label}</Pill>
      {s.problems.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {s.problems.map((p) => (
            <Pill key={p.text} tone={p.tone} className="font-normal">
              {p.text}
            </Pill>
          ))}
        </div>
      )}
      {s.throttling && <div className="whitespace-nowrap text-[11px] text-subtle">{s.throttling}</div>}
      {s.unknown && <div className="whitespace-nowrap text-[11px] text-warn">{s.unknown}</div>}
    </div>
  );
}

export function UnderProvisionedCount({ tailorings }: { tailorings: TailoringSummary[] }) {
  const n = tailorings.filter((t) => t.provisioning === 'underProvisioned').length;
  if (n === 0) return null;
  return (
    <Pill tone="warn">
      <AlertTriangle />
      {n} under-provisioned
    </Pill>
  );
}
