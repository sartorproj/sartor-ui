import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../lib/api';
import type { AtelierSummary } from '../lib/api';
import { Settings, CheckCircle, XCircle, Database, GitBranch, Activity, DollarSign } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState, Field, PageBody, PageHeader, PageLoading, Pill } from '@/components/ops';
import { displayText, formatCount } from '@/lib/format';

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

function Url({ value }: { value: unknown }) {
  const text = displayText(value, 'Not configured');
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

  return (
    <>
      {header}
      <PageBody>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Panel icon={<Database />} title="Prometheus">
            <Field label="URL">
              <Url value={atelier.prometheusUrl} />
            </Field>
            <Field label="Connection Status">
              <ConnectionPill connected={atelier.prometheusConnected} />
            </Field>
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
              {atelier.openCostUrl && (
                <Field label="URL">
                  <Url value={atelier.openCostUrl} />
                </Field>
              )}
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
