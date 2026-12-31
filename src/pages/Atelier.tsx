import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ErrorNote } from '@/components/AnalyticsNotes';
import { FirstStart } from '@/components/FirstStart';
import { Page } from '@/components/Page';
import { Loading, State } from '@/components/State';
import { Button } from '@/components/ui/button';
import { isProblem } from '@/lib/v2/client';
import { atelierSummary } from '@/lib/v2/adapters';
import { settingsQuery, workloadsQuery } from '@/lib/v2/queries';
import { AlertTriangle, Settings, CheckCircle, XCircle, Database, GitBranch, Activity, DollarSign } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, Pill } from '@/components/ops';
import { displayText, formatCount } from '@/lib/format';
import { gitConnectionNotice, gitProviderLabel } from '@/lib/gitops';
import { metricsSource } from '@/lib/metricsSource';
import { settingValue } from '@/lib/sizing';
import { cn } from '@/lib/utils';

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

function Panel({ icon, title, note, children }: { icon: ReactNode; title: string; note?: ReactNode; children: ReactNode }) {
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
        {note && <p className="pt-2.5 text-13 text-subtle">{note}</p>}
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
  const { data: settings, isLoading, error, refetch: refetchSettings } = useQuery(settingsQuery());
  const { data: scan } = useQuery(workloadsQuery());
  const atelier = settings && atelierSummary(settings, scan?.total ?? 0);

  if (isLoading) {
    return (
      <Page title="Settings">
        <Loading what="the settings" />
      </Page>
    );
  }

  if (!atelier) {
    return (
      <Page title="Settings" sentence={error && !isProblem(error, 'atelier_not_found') ? undefined : 'No Atelier configured yet.'}>
        {error && !isProblem(error, 'atelier_not_found') ? (
          <ErrorNote error={error} onRetry={() => void refetchSettings()} what="the settings" />
        ) : (
          <>
            <State
              kind="off"
              title="No Atelier Found"
              action={
                <Button asChild size="sm" variant="outline">
                  <Link to="/generator">Open YAML generator</Link>
                </Button>
              }
            >
              Set <code className="rounded bg-muted px-1 font-mono text-foreground">metrics.url</code> in the Helm chart to create an Atelier automatically, or generate an Atelier resource to configure Sartor.
            </State>
            <FirstStart hasAtelier={false} />
          </>
        )}
      </Page>
    );
  }

  const source = metricsSource(atelier);
  const gitNotice = gitConnectionNotice(atelier);
  const disconnected = [
    source.connected !== true && 'metrics source',
    atelier.gitProviderType && atelier.gitProviderConnected !== true && 'Git provider',
    atelier.argoCDEnabled && atelier.argoCDConnected !== true && 'ArgoCD',
    atelier.openCostEnabled && atelier.openCostConnected !== true && 'OpenCost',
  ].filter(Boolean) as string[];
  const sentence =
    disconnected.length > 0
      ? `Disconnected: ${disconnected.join(', ')}.`
      : atelier.gitProviderType
        ? 'All connections working.'
        : 'Metrics connected. No Git provider configured (recommend-only).';

  return (
    <Page
      title="Settings"
      sentence={sentence}
      actions={<span className="font-mono text-subtle">{displayText(atelier.name, '')}</span>}
    >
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

          <Panel
            icon={<GitBranch />}
            title="Git Provider"
            note={
              !gitNotice && atelier.gitProviderConnected !== true && (
                <>
                  The <span className="font-mono">GitProviderConnected</span> condition in the status of the Atelier says why.
                </>
              )
            }
          >
            <Field label="Type">
              {gitProviderLabel(atelier.gitProviderType) ?? 'Not configured'}
            </Field>
            <Field label="Connection Status">
              <ConnectionPill connected={atelier.gitProviderConnected} />
            </Field>
            {gitNotice && (
              <div className="pt-2.5 text-[12.5px]">
                <dt className={cn('flex items-start gap-1.5 font-semibold', atelier.gitProviderConnected === true ? 'text-warn' : 'text-bad')}>
                  <AlertTriangle aria-hidden className="mt-0.5 size-3.5 shrink-0" />
                  <span className="min-w-0 [overflow-wrap:anywhere]">{gitNotice.title}</span>
                </dt>
                {gitNotice.message && (
                  <dd className="mt-1 max-h-40 overflow-y-auto whitespace-pre-wrap text-muted-foreground [overflow-wrap:anywhere]">{gitNotice.message}</dd>
                )}
              </div>
            )}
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

          {atelier.fluxEnabled === true && (
            <Panel
              icon={<Activity />}
              title="Flux"
              note="Sartor reads the HelmRelease or Kustomization of a workload. The Tailoring warns when a merge may not reach the workload, and says when the permission to read is missing."
            >
              <Field label="Read access">
                <Pill tone="good">Enabled</Pill>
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
            <Field label="Managed workloads">
              <span className="font-mono text-base tabular-nums">{formatCount(atelier.managedTailorings)}</span>
            </Field>
          </Panel>

          {(settings.analysisWindow || settings.pullRequests || settings.safetyRails) && (
            <Panel icon={<Settings />} title="Defaults">
              {settings.analysisWindow && <Field label="Analysis window">{settings.analysisWindow}</Field>}
              {settings.pullRequests?.cooldownPeriod && <Field label="Pull request cooldown">{settings.pullRequests.cooldownPeriod}</Field>}
              {settings.pullRequests?.minChangePercent !== undefined && (
                <Field label="Smallest change for a pull request">{settings.pullRequests.minChangePercent}%</Field>
              )}
              {settings.pullRequests?.maxChangePercent !== undefined && (
                <Field label="Largest change per pull request">
                  {settingValue('maxChangePercent', settings.pullRequests.maxChangePercent)}
                  <span className="text-subtle"> — unless a strategy or policy sets one</span>
                </Field>
              )}
              {settings.pullRequests?.baseBranch && <Field label="Base branch">{settings.pullRequests.baseBranch}</Field>}
              {settings.pullRequests?.branchPrefix && (
                <Field label="Branch prefix">
                  <span className="font-mono">{settings.pullRequests.branchPrefix}</span>
                </Field>
              )}
              {settings.pullRequests?.labels && settings.pullRequests.labels.length > 0 && (
                <Field label="Pull request labels">{settings.pullRequests.labels.join(', ')}</Field>
              )}
              {settings.safetyRails?.minCPU && <Field label="Smallest CPU request"><span className="font-mono">{settings.safetyRails.minCPU}</span></Field>}
              {settings.safetyRails?.minMemory && <Field label="Smallest memory request"><span className="font-mono">{settings.safetyRails.minMemory}</span></Field>}
              {settings.safetyRails?.maxCPU && <Field label="Largest CPU request"><span className="font-mono">{settings.safetyRails.maxCPU}</span></Field>}
              {settings.safetyRails?.maxMemory && <Field label="Largest memory request"><span className="font-mono">{settings.safetyRails.maxMemory}</span></Field>}
            </Panel>
          )}

          {settings.targetKinds && settings.targetKinds.length > 0 && (
            <Panel icon={<Activity />} title="More workload kinds">
              {settings.targetKinds.map((t) => (
                <Field key={t.definition} label={t.definition}>
                  {t.state}
                  {t.message && <span className="text-subtle"> — {t.message}</span>}
                </Field>
              ))}
            </Panel>
          )}
        </div>
      {atelier.managedTailorings === 0 && <FirstStart gitConnected={atelier.gitProviderConnected === true} />}
    </Page>
  );
}
