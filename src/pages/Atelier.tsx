import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../lib/api';
import type { AtelierSummary } from '../lib/api';
import { Settings, CheckCircle, XCircle, Database, GitBranch, Activity, DollarSign } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState, Field, PageBody, PageHeader, PageLoading, Pill } from '@/components/ops';
import { displayText, formatCount } from '@/lib/format';
import { metricsSource } from '@/lib/metricsSource';

function ConnectionPill({ connected }: { connected: unknown }) {
  return connected === true ? (
    <Pill tone="good">
      <CheckCircle />
      Connected
    </Pill>
  ) : (
    <Pill tone="bad">
      <XCircle />
      Disconnected
    </Pill>
  );
}

function Panel({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <span className="text-subtle [&_svg]:size-4">{icon}</span>
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <dl>{children}</dl>
      </CardContent>
    </Card>
  );
}

/** The server hides credentials in URLs, and sends an empty one when it cannot tell what to hide. */
function Url({ value }: { value: unknown }) {
  const text = displayText(value, '');
  if (!text) return <span className="text-subtle">Not set, or not a valid URL</span>;
  return (
    <span className="font-mono" title={text}>
      {text}
    </span>
  );
}

export default function Atelier() {
  const { data: atelier, isLoading } = useQuery<AtelierSummary>({
    queryKey: ['atelier'],
    queryFn: () => apiClient.getAtelier(),
    refetchInterval: 30000,
  });

  const header = (
    <PageHeader
      crumbs={[{ label: 'Atelier Configuration' }]}
      description="Global configuration and connection status"
      actions={atelier ? <span className="font-mono text-subtle">{displayText(atelier.name, '')}</span> : undefined}
    />
  );

  if (isLoading) {
    return (
      <>
        {header}
        <PageLoading label="Loading Atelier" />
      </>
    );
  }

  if (!atelier) {
    return (
      <>
        {header}
        <PageBody>
          <EmptyState icon={<Settings />} title="No Atelier Found">
            Create an Atelier resource to configure Sartor
          </EmptyState>
        </PageBody>
      </>
    );
  }

  const source = metricsSource(atelier);

  return (
    <>
      {header}
      <PageBody>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Panel icon={<Database />} title="Metrics Source">
            <Field label="Type">{source.label}</Field>
            <Field label="URL">
              <Url value={source.url} />
            </Field>
            {source.preset && <Field label="Reads">{source.preset}</Field>}
            <Field label="Connection Status">
              <ConnectionPill connected={source.connected} />
            </Field>
            {source.problem && (
              <div className="pt-2.5 text-[12.5px]">
                <dt className="text-subtle">Last connection check</dt>
                <dd className="mt-1 max-h-40 overflow-y-auto whitespace-pre-wrap text-bad [overflow-wrap:anywhere]">{source.problem}</dd>
              </div>
            )}
          </Panel>

          <Panel icon={<GitBranch />} title="Git Provider">
            <Field label="Type">
              <span className="capitalize">{displayText(atelier.gitProviderType, 'Not configured')}</span>
            </Field>
            <Field label="Connection Status">
              <ConnectionPill connected={atelier.gitProviderConnected} />
            </Field>
          </Panel>

          {atelier.argoCDEnabled && (
            <Panel icon={<Activity />} title="ArgoCD">
              <Field label="Enabled">
                <Pill tone="good">Yes</Pill>
              </Field>
              <Field label="Connection Status">
                <ConnectionPill connected={atelier.argoCDConnected} />
              </Field>
            </Panel>
          )}

          {atelier.openCostEnabled && (
            <Panel icon={<DollarSign />} title="OpenCost">
              <Field label="URL">
                <Url value={atelier.openCostUrl} />
              </Field>
              <Field label="Connection Status">
                <ConnectionPill connected={atelier.openCostConnected} />
              </Field>
            </Panel>
          )}

          <Panel icon={<Activity />} title="Statistics">
            <Field label="Managed Tailorings">
              <span className="font-mono text-base tabular-nums">{formatCount(atelier.managedTailorings)}</span>
            </Field>
            <Field label="Batch Mode">
              <Pill tone={atelier.batchMode ? 'info' : 'neutral'}>{atelier.batchMode ? 'Enabled' : 'Disabled'}</Pill>
            </Field>
          </Panel>
        </div>
      </PageBody>
    </>
  );
}
