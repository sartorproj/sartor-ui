import { UserCog } from 'lucide-react';
import type { Area, AttentionItem } from '@/areas/types';
import { keepsAccess, keepsAudit, mayManageAccess, mayReadAudit } from '@/lib/access';
import type { ServerState } from '@/lib/server';
import { apiV2 } from '@/lib/v2/api';

const seesRules = ({ info }: ServerState) => mayManageAccess(info) && keepsAccess(info);
const seesPeople = (server: ServerState) => seesRules(server) && !!server.signIn;
const seesGroups = (server: ServerState) => seesRules(server) && !!server.signIn?.providers.some((p) => p.scim);
const seesAudit = ({ info }: ServerState) => mayReadAudit(info) && keepsAudit(info);

export const access: Area = {
  id: 'access',
  nav: {
    group: 'setup',
    label: 'Access',
    icon: UserCog,
    to: '/access',
    words: ['access rules', 'audit', 'audit log', 'people', 'groups', 'scim', 'roles', 'permissions'],
    tabs: [
      { to: '/access', label: 'Access rules', words: ['roles', 'permissions'], shown: seesRules },
      { to: '/people', label: 'People', words: ['users', 'sessions'], shown: seesPeople },
      { to: '/groups', label: 'Groups', words: ['scim', 'providers'], shown: seesGroups },
      { to: '/audit', label: 'Audit log', words: ['events', 'history'], shown: seesAudit },
    ],
  },
  shown: (server) => seesRules(server) || seesAudit(server),
  routes: {
    '/access': () => import('./AccessRules'),
    '/new-access-rule': () => import('./AccessRuleEdit').then((m) => ({ default: m.NewAccessRule })),
    '/access/:rule': () => import('./AccessRuleEdit').then((m) => ({ default: m.AccessRulePage })),
    '/people': () => import('./People'),
    '/groups': () => import('./Groups'),
    '/personal-tokens': () => import('./PersonalTokens'),
    '/audit': () => import('./AuditLog'),
  },
  attention: [
    {
      id: 'access-problems',
      what: 'the access status',
      shown: ({ info }) => !!info && (!!info.problems?.some((p) => p.code === 'adminGroupMissing') || !!info.caller.limited),
      load: async () => {
        const info = await apiV2.getServerInfo();
        const items: AttentionItem[] = [];
        for (const p of info.problems ?? []) {
          if (p.code === 'adminGroupMissing') {
            items.push({
              id: 'admin-group-missing',
              title: 'Nobody is admin through the admin group',
              text: p.message,
              tone: 'bad',
              action: { label: 'Show the groups', to: '/groups' },
            });
          }
        }
        if (info.caller.limited) {
          items.push({
            id: `caller-limited-${info.caller.limited.code}`,
            title: 'Your rights are reduced',
            text: info.caller.limited.message,
            tone: 'warn',
            action: mayManageAccess(info) ? { label: 'Show the groups', to: '/groups' } : { label: 'Open access rules', to: '/access' },
          });
        }
        return items;
      },
    },
  ],
};
