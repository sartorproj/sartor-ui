import { isMissing, type Schemas } from '@/lib/v2/client';
import type { AttentionItem, AttentionSource } from '@/areas/types';
import { formatCount } from '@/lib/format';
import { gitConnectionNotice, gitProviderLabel } from '@/lib/gitops';
import { metricsSource } from '@/lib/metricsSource';
import { apiV2 } from '@/lib/v2/api';
import { atelierSummary } from '@/lib/v2/adapters';
import { sentence } from '@/lib/words';

const TO = '/settings';
const TOKEN_REASONS = new Set(['TokenExpired', 'TokenExpiresSoon']);
const GIT_WAITS = new Set(['gitRefused', 'gitUnavailable']);

/** How many changes can't be written, where that is known. */
async function waitingForGit(clusters: string[]): Promise<string> {
  try {
    const { items, nextPageToken } = await apiV2.listAllChanges({ clusters, phases: ['proposed'] });
    const count = items.filter((c) => c.phase === 'proposed' && c.waitingFor && GIT_WAITS.has(c.waitingFor.code)).length;
    if (count === 0) return '';
    return ` ${nextPageToken ? 'At least ' : ''}${formatCount(count)} ${count === 1 ? 'change waits' : 'changes wait'} for it.`;
  } catch {
    return '';
  }
}

export function connectionItems(settings: Schemas['Settings'], waiting = ''): AttentionItem[] {
  const items: AttentionItem[] = [];
  const atelier = atelierSummary(settings);

  const { type, connected, reason } = settings.gitProvider;
  const notice = gitConnectionNotice(atelier);
  if (type && (notice || !connected)) {
    const name = gitProviderLabel(type)!;
    items.push({
      id: 'git',
      tone: connected ? 'warn' : 'bad',
      title: connected ? (reason === 'TokenExpiresSoon' ? `The token for ${name} expires soon` : `${name} needs a look`) : `Sartor can't write to ${name}`,
      text: `${sentence(notice?.message ?? notice?.title ?? 'It is not connected, and the server gives no reason')}${waiting}`,
      action: { label: reason && TOKEN_REASONS.has(reason) ? 'Renew the token' : 'See the connection', to: TO },
    });
  }

  const source = metricsSource(atelier);
  if (!source.connected) {
    items.push({
      id: 'metrics',
      tone: 'bad',
      title: `Sartor can't read the usage from ${source.label}`,
      text: `${sentence(source.problem ?? 'It is not connected, and the server gives no reason')} Recommendations stay as they are until it can.`,
      action: { label: 'See the connection', to: TO },
    });
  }

  const others: Array<[id: string, name: string, integration: Schemas['Integration'] | undefined, missing: string]> = [
    ['argocd', 'Argo CD', settings.argoCD, 'Sartor may not find where a workload is deployed from.'],
    ['flux', 'Flux', settings.flux, 'Sartor may not find where a workload is deployed from.'],
    ['opencost', 'OpenCost', settings.openCost, 'The costs are missing until it answers.'],
  ];
  for (const [id, name, integration, missing] of others) {
    if (integration?.enabled && integration.connected === false) items.push({ id, tone: 'warn', title: `${name} doesn't answer`, text: missing, action: { label: 'See the connection', to: TO } });
  }
  return items;
}

export const connectionAttention: AttentionSource = {
  id: 'connections',
  what: 'the connections',
  load: async (clusters) => {
    let settings: Schemas['Settings'];
    try {
      settings = await apiV2.getSettings();
    } catch (error) {
      if (!isMissing(error)) throw error;
      return [{ id: 'none', tone: 'warn', title: 'Sartor has no settings yet', text: 'There is no Atelier, which says where the metrics and the repository are. Nothing is analyzed without it.', action: { label: 'Write the settings', to: '/generator' } }];
    }
    const { type, connected } = settings.gitProvider;
    return connectionItems(settings, type && !connected ? await waitingForGit(clusters) : '');
  },
};
