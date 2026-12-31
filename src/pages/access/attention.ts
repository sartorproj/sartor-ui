import type { AttentionItem, AttentionSource } from '@/areas/types';
import { keepsAccess, mayManageAccess } from '@/lib/access';
import { apiV2 } from '@/lib/v2/api';

const action = { label: 'Show the groups', to: '/groups' };

/**
 * What is wrong with the groups of identity providers. Only for those who can do something about it: whoever
 * has fewer rights because of it reads that above every page.
 */
export const groupAttention: AttentionSource = {
  id: 'groups',
  what: 'the groups of the identity provider',
  shown: ({ info, signIn }) => mayManageAccess(info) && keepsAccess(info) && !!signIn?.providers.some((p) => p.scim),
  load: async () => {
    const [{ problems = [] }, providers] = await Promise.all([apiV2.getServerInfo(), apiV2.listScimProviders()]);
    const noAdmins = problems.filter((p) => p.code === 'adminGroupMissing');
    return [
      ...noAdmins.map((p, i): AttentionItem => ({ id: `admins-${i}`, title: 'Nobody is admin through the admin group', text: p.message, tone: 'bad', action })),
      ...providers.items
        .filter((p) => p.limitedSince)
        .map(
          (p): AttentionItem => ({
            id: `limited-${p.id}`,
            title: `The groups of ${p.name} give at most the role viewer`,
            text: `The database was restored from a backup. Confirm that ${p.name} has sent all people and groups again.`,
            tone: 'warn',
            since: Date.parse(p.limitedSince!),
            action,
          }),
        ),
    ];
  },
};
