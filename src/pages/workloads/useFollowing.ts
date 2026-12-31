import { keepsPolicies, mayWritePolicies } from '@/lib/access';
import { useServer } from '@/lib/server';

/** How this server lets Sartor follow workloads: with a policy, or without a database with a Tailoring. */
export function useFollowing() {
  const { info } = useServer();
  const policies = keepsPolicies(info);
  if (!policies) return { by: 'Tailoring' as const, to: '/generator', label: 'Write a Tailoring' };
  return { by: 'policy' as const, to: mayWritePolicies(info) ? '/new-policy' : undefined, label: 'Choose workloads' };
}
