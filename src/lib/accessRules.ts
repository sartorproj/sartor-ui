import { placeText } from './access';
import { covers } from './names';
import { POLICY_NAME, type Difference } from './policies';
import { splitNames } from './sizing';
import { DASH } from './format';
import type { Schemas } from './v2/client';

export type AccessRule = Schemas['AccessRule'];
export type AccessRuleInput = Schemas['AccessRuleInput'];
export type ApiKey = Schemas['ApiKey'];
type Subject = Schemas['AccessSubject'];
type Role = Schemas['AccessRole'];

const ROLES: Record<Role, { does: string; may: string }> = {
  viewer: { does: 'reads', may: 'read' },
  operator: { does: 'also changes how workloads are sized, and writes to Git', may: 'change how workloads are sized and write to Git' },
  approver: { does: 'also decides about changes that wait for an approval', may: 'decide about changes that wait for an approval' },
  admin: { does: 'does everything, also policies, clusters and access rules', may: 'do everything' },
};

/** What a rule can give. An API key can never approve. */
export const roleOptions = (subjectType: string) =>
  (Object.keys(ROLES) as Role[]).filter((role) => role !== 'approver' || subjectType !== 'apiKey').map((role) => ({ value: role, label: `${role}: ${ROLES[role].does}` }));

export function subjectText({ type, id, name }: { type: string; id?: string; name?: string }): string {
  return `${type === 'apiKey' ? 'API key' : type} ${name || id || ''}`.trim();
}

export const isSame = (a: { type: string; id?: string } | undefined, b: { type: string; id?: string } | undefined): boolean => !!a?.id && a.type === b?.type && a.id === b.id;

export interface AccessRuleDraft {
  name: string;
  description: string;
  subject: Subject;
  role: Role | '';
  clusters: string;
  namespaces: string;
}

export const ruleDraft = (rule?: AccessRule): AccessRuleDraft => ({
  name: rule?.name ?? '',
  description: rule?.description ?? '',
  subject: rule ? { type: rule.subject.type, id: rule.subject.id } : { type: 'apiKey', id: '' },
  role: rule?.role ?? '',
  clusters: rule?.clusters?.join(', ') ?? '',
  namespaces: rule?.namespaces?.join(', ') ?? '',
});

const MAX_NAMES = 100;
const some = (names: string[]) => (names.length > 0 ? names : undefined);

export type RuleErrors = Partial<Record<keyof AccessRuleDraft, string>>;

/** What the form would send, and what is wrong with it. */
export function parseRule(draft: AccessRuleDraft): { input: AccessRuleInput; errors: RuleErrors } {
  const everywhere = draft.role === 'admin';
  const clusters = everywhere ? [] : splitNames(draft.clusters);
  const namespaces = everywhere ? [] : splitNames(draft.namespaces);
  const errors: RuleErrors = {};
  if (!POLICY_NAME.test(draft.name.trim())) errors.name = 'Up to 63 lower case letters, digits and dashes';
  if (draft.description.trim().length > 1000) errors.description = 'At most 1000 characters';
  if (!draft.subject.id.trim()) errors.subject = 'Choose who gets the role';
  if (!draft.role) errors.role = 'Choose a role';
  if (clusters.length > MAX_NAMES) errors.clusters = `At most ${MAX_NAMES} names`;
  if (namespaces.length > MAX_NAMES) errors.namespaces = `At most ${MAX_NAMES} names`;
  return {
    input: {
      description: draft.description.trim() || undefined,
      subject: { type: draft.subject.type, id: draft.subject.id.trim() },
      role: draft.role || 'viewer',
      clusters: some(clusters),
      namespaces: some(namespaces),
    },
    errors,
  };
}

/** "The API key ci may read in all clusters." */
export const ruleSentence = ({ subject, role, clusters, namespaces }: Pick<AccessRuleInput, 'subject' | 'role' | 'clusters' | 'namespaces'>): string =>
  `The ${subjectText(subject)} may ${Object.hasOwn(ROLES, role) ? ROLES[role].may : `do what the role ${role} allows`} in ${placeText({ clusters, namespaces })}.`;

/** The names among those of a rule that stand for no cluster that is known. */
export const unknownClusters = (text: string, clusters: string[]): string[] => splitNames(text).filter((name) => !clusters.some((c) => covers(name, c)));

const FIELDS: Array<[name: string, label: string, text: (r: AccessRule) => string]> = [
  ['subject', 'Who', (r) => subjectText(r.subject)],
  ['role', 'Role', (r) => r.role],
  ['where', 'Where', placeText],
  ['description', 'Description', (r) => r.description ?? DASH],
];

export const ruleDifferences = (before: AccessRule, after: AccessRule): Difference[] =>
  FIELDS.map(([name, label, text]) => ({ name, label, before: text(before), after: text(after) })).filter((d) => d.before !== d.after);
