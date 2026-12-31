import { Link } from 'react-router';
import { overruling, type Policy, type PolicyInput } from '@/lib/policies';

const SHOWN = 5;

/** A policy that only recommends protects nothing from one with a higher priority that opens pull requests. */
export function Overruled({ policy, others }: { policy: Pick<PolicyInput, 'priority' | 'mode' | 'enabled'> & Pick<Policy, 'scope'>; others: Policy[] }) {
  const over = overruling(policy, others);
  if (over.length === 0) return null;
  return (
    <p role="status" className="rounded-lg border border-warn/30 bg-warn/10 px-5 py-2.5 text-[13px] text-warn [overflow-wrap:anywhere]">
      This policy doesn&apos;t stop all pull requests. Where these also match, they decide, because they have a higher priority:{' '}
      {over.slice(0, SHOWN).map((p, i) => (
        <span key={p.name}>
          {i > 0 && ', '}
          <Link to={`/policies/${encodeURIComponent(p.name)}`} className="underline underline-offset-2">
            {p.name}
          </Link>{' '}
          ({p.priority})
        </span>
      ))}
      {over.length > SHOWN && ` and ${over.length - SHOWN} more`}.
    </p>
  );
}
