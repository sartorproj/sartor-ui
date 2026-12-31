import { Boxes } from 'lucide-react';
import type { Area } from '@/areas/types';

export const workloads: Area = {
  id: 'workloads',
  nav: {
    group: 'optimise',
    label: 'Workloads',
    icon: Boxes,
    to: '/workloads',
    words: ['tailorings', 'deployments', 'recommendations'],
    tabs: [
      { to: '/workloads', label: 'Followed' },
      { to: '/discovery', label: 'Discovery', words: ['not followed', 'scan', 'gpu'] },
    ],
  },
  routes: {
    '/workloads': () => import('../Tailorings'),
    '/clusters/:cluster/namespaces/:namespace/workloads/:kind/:name': () => import('../TailoringDetail'),
    '/discovery': () => import('../Discovery'),
    // Where only the Tailoring is known.
    '/clusters/:cluster/tailorings/:namespace/:name': () => import('../TailoringRedirect'),
    '/tailorings/:namespace/:name': () => import('../TailoringRedirect'),
  },
  redirects: { '/tailorings': '/workloads' },
};
