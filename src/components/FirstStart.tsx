import { Link } from 'react-router';
import { Panel } from '@/components/Page';
import { Button } from '@/components/ui/button';
import { acceptsAgents, keepsPolicies, mayAddClusters, mayWritePolicies } from '@/lib/access';
import { useServer } from '@/lib/server';

interface Step {
  title: string;
  body: string;
  to?: string;
  action?: string;
}

/** Shown on a fresh install before the first workloads are analyzed. */
export function FirstStart({ hasAtelier = true, gitConnected }: { hasAtelier?: boolean; gitConnected?: boolean }) {
  const { info, agentsUnavailable } = useServer();
  const canAddCluster = acceptsAgents(info) && !agentsUnavailable && mayAddClusters(info);
  const canAddPolicy = keepsPolicies(info) && mayWritePolicies(info);

  const steps: Step[] = [
    hasAtelier
      ? {
          title: '1. Wait for the first scan, or follow a workload',
          body: 'With auto-discovery enabled (server.autoDiscover.enabled=true), Sartor finds workloads on its own. To follow one workload right away, generate a Tailoring manifest.',
          to: '/generator',
          action: 'Open YAML generator',
        }
      : {
          title: '1. Connect a metrics source',
          body: 'Set metrics.url in the Helm chart to create the Atelier automatically, or generate an Atelier manifest and apply it to the cluster.',
          to: '/generator',
          action: 'Open YAML generator',
        },
    {
      title: '2. Add Git write-back when ready for pull requests',
      body:
        gitConnected === true
          ? 'Git is connected. Sartor can open pull requests once workloads have recommendations.'
          : 'Without a Git provider, Sartor analyzes workloads and shows recommendations without opening pull requests. Add credentials via integrations.existingSecret in Helm when ready.',
      to: '/settings',
      action: 'View settings',
    },
    ...(canAddCluster
      ? [
          {
            title: '3. Connect another cluster',
            body: 'Register a cluster to get a one-time token and CA hash. Pass them as agent.token and agent.caHash when installing the agent chart.',
            to: '/new-cluster',
            action: 'Add a cluster',
          },
        ]
      : []),
    ...(canAddPolicy
      ? [
          {
            title: `${canAddCluster ? '4' : '3'}. Set guardrails with a policy`,
            body: 'Policies apply minimum and maximum requests, cooldowns, or recommend-only mode across namespaces and clusters.',
            to: '/new-policy',
            action: 'New policy',
          },
        ]
      : []),
  ];

  return (
    <Panel title="Getting started" note="No workloads analyzed yet">
      <ol className="grid gap-3 sm:grid-cols-2">
        {steps.map((step) => (
          <li key={step.title} className="flex flex-col justify-between gap-2 rounded-md border border-border bg-background/50 p-3.5">
            <div>
              <p className="font-medium text-foreground">{step.title}</p>
              <p className="mt-1 text-13 text-muted-foreground [overflow-wrap:anywhere]">{step.body}</p>
            </div>
            {step.to && step.action && (
              <div>
                <Button asChild size="sm" variant="outline">
                  <Link to={step.to}>{step.action}</Link>
                </Button>
              </div>
            )}
          </li>
        ))}
      </ol>
    </Panel>
  );
}
