import { GitPullRequest } from 'lucide-react';
import type { Area } from '@/areas/types';

export const changes: Area = {
  id: 'changes',
  nav: { group: 'troubleshoot', label: 'Changes', icon: GitPullRequest, to: '/changes', words: ['pull requests', 'merge requests', 'history'] },
  routes: {
    '/changes': () => import('../Changes'),
    '/changes/:change': () => import('../ChangeDetail'),
  },
};
