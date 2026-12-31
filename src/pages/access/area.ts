import { UserCog } from 'lucide-react';
import type { Area } from '@/areas/types';
import { keepsAccess, keepsAudit, mayManageAccess, mayReadAudit } from '@/lib/access';
import type { ServerState } from '@/lib/server';

const seesRules = ({ info }: ServerState) => mayManageAccess(info) && keepsAccess(info);
const seesAudit = ({ info }: ServerState) => mayReadAudit(info) && keepsAudit(info);

export const access: Area = {
  id: 'access',
  nav: {
    group: 'setup',
    label: 'Access',
    icon: UserCog,
    to: '/access',
    words: ['access rules', 'audit', 'audit log', 'roles', 'permissions'],
    tabs: [
      { to: '/access', label: 'Access rules', words: ['roles', 'permissions'], shown: seesRules },
      { to: '/audit', label: 'Audit log', words: ['events', 'history'], shown: seesAudit },
    ],
  },
  shown: (server) => seesRules(server) || seesAudit(server),
  routes: {
    '/access': () => import('./AccessRules'),
    '/new-access-rule': () => import('./AccessRuleEdit').then((m) => ({ default: m.NewAccessRule })),
    '/access/:rule': () => import('./AccessRuleEdit').then((m) => ({ default: m.AccessRulePage })),
    '/audit': () => import('./AuditLog'),
  },
};
