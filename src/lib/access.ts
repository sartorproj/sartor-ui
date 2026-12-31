import type { Schemas } from './v2/client';

type Info = Schemas['ServerInfo'] | undefined;

/** The server decides in the end. This only keeps controls away that it would refuse. */
const isAdmin = (info: Info) => info?.caller.role === 'admin' && info.caller.authenticated;

/** Without API keys everyone may write, but not administer. */
export function mayOverride(info: Info, cluster: string): boolean {
  if (!info || (info.caller.role !== 'operator' && info.caller.role !== 'admin')) return false;
  return !info.caller.clusters || info.caller.clusters.includes(cluster);
}

export const mayWritePolicies = (info: Info): boolean => isAdmin(info);

export const mayAddClusters = (info: Info): boolean => isAdmin(info) && !info?.caller.clusters;

export const mayRenewTokens = (info: Info, cluster: string): boolean => isAdmin(info) && (!info?.caller.clusters || info.caller.clusters.includes(cluster));

/** A key for some clusters only changes policies that name them in every row, and no others. */
export function mayChangePolicy(info: Info, { scope }: Pick<Schemas['Policy'], 'scope'>): boolean {
  const clusters = info?.caller.clusters;
  if (!mayWritePolicies(info) || !clusters) return mayWritePolicies(info);
  const own = (names: string[] | undefined) => (names ?? []).every((name) => clusters.includes(name));
  return !scope.otherClusters && !!scope.include?.length && scope.include.every((s) => !!s.clusters?.length && own(s.clusters)) && (scope.exclude ?? []).every((s) => own(s.clusters));
}

/** Policies and overrides are kept in the database. */
export const keepsPolicies = (info: Info): boolean => info?.database !== 'none' && !info?.missing.some((m) => m.feature === 'policies');

/** Why the server can't say what holds nodes; undefined when it can, or doesn't say. */
export const nodeBlockersMissing = (info: Info): string | undefined => info?.missing.find((m) => m.feature === 'consolidation')?.reason;

export const acceptsAgents = (info: Info): boolean => !!info && !info.missing.some((m) => m.feature === 'agents');
