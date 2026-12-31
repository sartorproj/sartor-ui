import { GitPullRequest } from 'lucide-react';
import type { Area } from '@/areas/types';
import { someCanApply } from '@/lib/applying';
import { applyingAttention } from './attention';

export const changes: Area = {
  id: 'changes',
  nav: {
    group: 'troubleshoot',
    label: 'Changes',
    icon: GitPullRequest,
    to: '/changes',
    words: ['pull requests', 'merge requests', 'history'],
    tabs: [
      { to: '/changes', label: 'All changes' },
      { to: '/changes/without-git', label: 'Without Git', words: ['agent', 'pause', 'stop', 'undo'], shown: someCanApply },
    ],
  },
  routes: {
    '/changes': () => import('./Changes'),
    '/changes/without-git': () => import('./WithoutGit'),
    '/changes/:change': () => import('./ChangeDetail'),
  },
  attention: [applyingAttention],
};
