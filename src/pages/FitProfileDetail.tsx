import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router';
import { AlertCircle, AlertTriangle, CheckCircle, XCircle } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState, Eyebrow, Field, PageBody, PageHeader, PageLoading, Pill } from '@/components/ops';
import { displayText, pluralCount } from '@/lib/format';
import { fitProfileQuery } from '@/lib/v2/queries';

function YesNo({ value }: { value: unknown }) {
  return value === true ? <Pill tone="good">Yes</Pill> : <Pill tone="bad">No</Pill>;
}

function formatTimestamp(value: unknown): string {
  if (typeof value !== 'string') return displayText(value);
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? displayText(value) : date.toLocaleString();
}

const RAILS: Array<{ key: 'minCPU' | 'minMemory' | 'maxCPU' | 'maxMemory'; label: string }> = [
  { key: 'minCPU', label: 'Minimum CPU request' },
  { key: 'minMemory', label: 'Minimum memory request' },
  { key: 'maxCPU', label: 'Maximum CPU request' },
  { key: 'maxMemory', label: 'Maximum memory request' },
];

export default function FitProfileDetail() {
  const { cluster, namespace, name } = useParams<{ cluster: string; namespace: string; name: string }>();
  const ref = cluster && namespace && name ? { cluster, namespace, name } : undefined;
  const { data: fitProfile, isLoading, error } = useQuery(fitProfileQuery(ref));

  const crumbs = [
    { label: 'Fit Profiles', to: '/fitprofiles' },
    { label: fitProfile ? displayText(fitProfile.displayName || fitProfile.name, name) : (name ?? '') },
  ];

  if (isLoading) {
    return (
      <>
        <PageHeader crumbs={crumbs} />
        <PageLoading label="Loading Fit Profile" />
      </>
    );
  }

  if (error || !fitProfile) {
    return (
      <>
        <PageHeader crumbs={crumbs} />
        <PageBody>
          <EmptyState icon={<AlertCircle className="text-bad" />} title="Fit Profile Not Found">
            {error instanceof Error ? error.message : 'The requested fit profile could not be found'}
          </EmptyState>
        </PageBody>
      </>
    );
  }

  const rails = fitProfile.safetyRails ? RAILS.filter((r) => fitProfile.safetyRails?.[r.key]) : [];
  const parameters = fitProfile.parameters && typeof fitProfile.parameters === 'object' ? Object.entries(fitProfile.parameters) : [];

  return (
    <>
      <PageHeader
        crumbs={crumbs}
        actions={
          fitProfile.validation &&
          (fitProfile.validation.strategyValid && fitProfile.validation.parametersValid ? (
            <Pill tone="good">
              <CheckCircle />
              Valid
            </Pill>
          ) : (
            <Pill tone="bad">
              <XCircle />
              Invalid
            </Pill>
          ))
        }
      />
      <PageBody>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Configuration</CardTitle>
            </CardHeader>
            <CardContent>
              <dl>
                <Field label="Cluster">
                  <span className="font-mono">{displayText(fitProfile.cluster)}</span>
                </Field>
                <Field label="Namespace">
                  <span className="font-mono">{displayText(fitProfile.namespace)}</span>
                </Field>
                <Field label="Strategy">
                  <span className="font-mono">{displayText(fitProfile.strategy)}</span>
                </Field>
                <Field label="Priority">{displayText(fitProfile.priority, 'Default')}</Field>
                <Field label="Usage">
                  <span title="Workloads that use it, of those this key can see">{pluralCount(fitProfile.workloads, 'workload')}</span>
                </Field>
                {fitProfile.createdAt && <Field label="Created">{formatTimestamp(fitProfile.createdAt)}</Field>}
              </dl>
            </CardContent>
          </Card>

          {fitProfile.validation && (
            <Card>
              <CardHeader>
                <CardTitle>Status</CardTitle>
              </CardHeader>
              <CardContent>
                <dl>
                  <Field label="Strategy Valid">
                    <YesNo value={fitProfile.validation.strategyValid} />
                  </Field>
                  <Field label="Parameters Valid">
                    <YesNo value={fitProfile.validation.parametersValid} />
                  </Field>
                  <Field label="Last Validated">{formatTimestamp(fitProfile.validation.checkedAt)}</Field>
                </dl>
              </CardContent>
            </Card>
          )}
        </div>

        {fitProfile.validation?.message && (
          <div role="alert" className="flex gap-2 rounded-md border border-warn/30 bg-warn/10 px-3 py-2.5 text-[13px]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warn" />
            <div className="min-w-0">
              <p className="font-medium text-warn">Validation Message</p>
              <p className="text-foreground [overflow-wrap:anywhere]">{displayText(fitProfile.validation.message)}</p>
            </div>
          </div>
        )}

        {fitProfile.description && (
          <Card>
            <CardHeader>
              <CardTitle>Description</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-[13px] text-muted-foreground [overflow-wrap:anywhere]">{displayText(fitProfile.description)}</p>
            </CardContent>
          </Card>
        )}

        {parameters.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle>Strategy Parameters</CardTitle>
              <CardDescription>Configuration parameters for the strategy</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                {parameters.map(([key, value]) => (
                  <div key={key} className="min-w-0 rounded-md border border-border bg-background px-3 py-2.5">
                    <Eyebrow className="truncate normal-case tracking-normal" title={key}>
                      {key}
                    </Eyebrow>
                    <div className="mt-1 text-[13px] text-foreground">
                      {typeof value === 'object' && value !== null ? (
                        <pre className="mt-1 overflow-x-auto rounded bg-muted p-2 font-mono text-xs">{JSON.stringify(value, null, 2)}</pre>
                      ) : (
                        <span className="break-all font-mono">{String(value)}</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {rails.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle>Safety Rails</CardTitle>
              <CardDescription>The requests recommendations of this profile stay between</CardDescription>
            </CardHeader>
            <CardContent>
              <dl>
                {rails.map((rail) => (
                  <Field key={rail.key} label={rail.label}>
                    <span className="font-mono">{fitProfile.safetyRails?.[rail.key]}</span>
                  </Field>
                ))}
              </dl>
            </CardContent>
          </Card>
        )}
      </PageBody>
    </>
  );
}
