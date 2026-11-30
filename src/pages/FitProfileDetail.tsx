import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router';
import { apiClient } from '../lib/api';
import type { FitProfile } from '../lib/api';
import { CheckCircle, XCircle, AlertCircle, AlertTriangle } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState, Eyebrow, Field, PageBody, PageHeader, PageLoading, Pill } from '@/components/ops';
import { displayText, pluralCount } from '@/lib/format';

function YesNo({ value }: { value: unknown }) {
  return value === true ? <Pill tone="good">Yes</Pill> : <Pill tone="bad">No</Pill>;
}

function formatTimestamp(value: unknown): string {
  if (typeof value !== 'string') return displayText(value);
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? displayText(value) : date.toLocaleString();
}

export default function FitProfileDetail() {
  const { namespace, name } = useParams<{ namespace: string; name: string }>();

  const { data: fitProfile, isLoading, error } = useQuery<FitProfile>({
    queryKey: ['fitprofile', namespace, name],
    queryFn: () => apiClient.getFitProfile(namespace!, name!),
    enabled: !!namespace && !!name,
  });

  const crumbs = [
    { label: 'Fit Profiles', to: '/fitprofiles' },
    { label: namespace ?? '' },
    { label: fitProfile ? displayText(fitProfile.spec?.displayName || fitProfile.metadata?.name, name) : (name ?? '') },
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

  const isValid = fitProfile.status?.conditions?.some(c => c.type === 'Ready' && c.status === 'True') ||
    (fitProfile.status?.parametersValid && fitProfile.status?.strategyValid);

  return (
    <>
      <PageHeader
        crumbs={crumbs}
        actions={
          isValid ? (
            <Pill tone="good">
              <CheckCircle />
              Valid
            </Pill>
          ) : (
            <Pill tone="bad">
              <XCircle />
              Invalid
            </Pill>
          )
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
              <Field label="Namespace"><span className="font-mono">{displayText(fitProfile.metadata.namespace)}</span></Field>
              <Field label="Strategy"><span className="font-mono">{displayText(fitProfile.spec.strategy)}</span></Field>
              <Field label="Priority"><span className="font-mono">{displayText(fitProfile.spec.priority, 'Default')}</span></Field>
              <Field label="Usage Count"><span className="font-mono">{pluralCount(fitProfile.status?.usageCount, 'Tailoring')}</span></Field>
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Status</CardTitle>
          </CardHeader>
          <CardContent>
            <dl>
              <Field label="Strategy Valid"><YesNo value={fitProfile.status?.strategyValid} /></Field>
              <Field label="Parameters Valid"><YesNo value={fitProfile.status?.parametersValid} /></Field>
              {fitProfile.status?.lastValidated && (
                <Field label="Last Validated"><span className="font-mono">{formatTimestamp(fitProfile.status.lastValidated)}</span></Field>
              )}
            </dl>
          </CardContent>
        </Card>
      </div>

      {fitProfile.spec.description && (
        <Card>
          <CardHeader>
            <CardTitle>Description</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-[13px] text-muted-foreground [overflow-wrap:anywhere]">{displayText(fitProfile.spec.description)}</p>
          </CardContent>
        </Card>
      )}

      {fitProfile.spec.parameters && (
        <Card>
          <CardHeader>
            <CardTitle>Strategy Parameters</CardTitle>
            <CardDescription>Configuration parameters for the strategy</CardDescription>
          </CardHeader>
          <CardContent>
            {(() => {
              try {
                // Try to parse parameters - could be raw JSON string or object
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                let params: any = fitProfile.spec.parameters;
                
                // If it's an object with a 'raw' property (RawExtension), parse it
                if (params && typeof params === 'object' && 'raw' in params && params.raw) {
                  params = JSON.parse(typeof params.raw === 'string' ? params.raw : String(params.raw));
                } else if (typeof params === 'string') {
                  // If it's a string, try to parse it
                  params = JSON.parse(params);
                }
                
                // If we successfully parsed it as an object, display it nicely in a grid
                if (params && typeof params === 'object' && !Array.isArray(params)) {
                  const entries = Object.entries(params);
                  return (
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                      {entries.map(([key, value]) => (
                        <div key={key} className="min-w-0 rounded-md border border-border bg-background px-3 py-2.5">
                          <Eyebrow className="truncate normal-case tracking-normal" title={key}>{key}</Eyebrow>
                          <div className="mt-1 text-[13px] text-foreground">
                            {typeof value === 'object' && value !== null ? (
                              <pre className="mt-1 overflow-x-auto rounded bg-muted p-2 font-mono text-xs">
                                {JSON.stringify(value, null, 2)}
                              </pre>
                            ) : (
                              <span className="break-all font-mono">{String(value)}</span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  );
                }
                
                // Fallback to raw JSON display
                return (
                  <pre className="overflow-x-auto rounded-md bg-muted p-4 font-mono text-xs">
                    {JSON.stringify(params, null, 2)}
                  </pre>
                );
              } catch {
                // If parsing fails, show raw value
                return (
                  <pre className="overflow-x-auto rounded-md bg-muted p-4 font-mono text-xs">
                    {JSON.stringify(fitProfile.spec.parameters, null, 2)}
                  </pre>
                );
              }
            })()}
          </CardContent>
        </Card>
      )}

      {fitProfile.status?.validationMessage && (
        <div role="alert" className="flex gap-2 rounded-md border border-warn/30 bg-warn/10 px-3 py-2.5 text-[13px]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warn" />
          <div className="min-w-0">
            <p className="font-medium text-warn">Validation Message</p>
            <p className="text-foreground [overflow-wrap:anywhere]">{displayText(fitProfile.status.validationMessage)}</p>
          </div>
        </div>
      )}
      </PageBody>
    </>
  );
}
