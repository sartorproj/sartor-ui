import { useQueries, useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import { AlertCircle, ExternalLink, GitPullRequest, Pause, Scissors } from 'lucide-react';
import {
  apiClient,
  embeddedExplanation,
  EndpointUnavailableError,
  tailoringMetricsTarget,
  type FitProfile,
  type Tailoring,
  type UsagePoint,
} from '@/lib/api';
import { EmptyState, PageBody, PageHeader, PageLoading, Pill, type PillTone } from '@/components/ops';
import { SummaryCard } from '@/components/detail/SummaryCard';
import { WarningList } from '@/components/detail/primitives';
import { AUTOSCALING_UNAVAILABLE_NOTE, AutoscalingFitSection, NO_SUGGESTION_NOTE } from '@/components/detail/AutoscalingFitSection';
import { ChangeHistoryCard } from '@/components/detail/ChangeHistoryCard';
import { ConfidenceCard } from '@/components/detail/ConfidenceCard';
import { ProfileRecommendationCard } from '@/components/detail/ProfileRecommendationCard';
import { RecommendationCard } from '@/components/detail/RecommendationCard';
import { SafetySignalsCard } from '@/components/detail/SafetySignalsCard';
import { CalculationCard } from '@/components/detail/CalculationCard';
import { DeployedBy } from '@/components/GitOps';
import { TailoringGPUs } from '@/components/gpu/TailoringGPUs';
import { UsageSection } from '@/components/detail/UsageSection';
import { errorMessage, usageQueryOptions } from '@/components/detail/usageQueries';
import {
  analysisLine,
  autoscalerChips,
  autoscalerContext,
  autoscalingFitModel,
  containerResources,
  countedPods,
  hasHorizontalScaler,
  recommendationGroups,
  savingEstimate,
  summaryTiles,
  summaryWarnings,
  verdict,
  workloadTotals,
  type AutoscalerContext,
  type ContainerResources,
  type ObservedUsage,
} from '@/lib/tailoringDetail';
import { changeHistory, webUrl } from '@/lib/changeHistory';
import { confidenceWarning, recommendationConfidence } from '@/lib/confidence';
import { containerSignals, safetyWarnings, withProvisioning } from '@/lib/provisioning';
import { gitOpsView, statusChangeLabel } from '@/lib/gitops';
import { profileRecommendation } from '@/lib/profileRecommendation';
import { statusWarnings } from '@/lib/statusWarnings';
import { median, peak, pointsFor, projectPods, supportsAggregation } from '@/lib/usageSeries';

/** The summary warnings read the CPU series of at most this many containers, the largest first. */
const OBSERVED_CONTAINERS = 6;

const CHIP_TONE: Record<string, PillTone> = { HPA: 'hpa', KEDA: 'keda', VPA: 'vpa' };
const PR_TONE: Record<string, PillTone> = { merged: 'good', open: 'info', closed: 'bad' };

function DetailHeader({ tailoring, ctx, strategy }: { tailoring: Tailoring; ctx: AutoscalerContext; strategy?: string }) {
  const { target, fitProfileRef } = tailoring.spec;
  const { status } = tailoring;
  const chips = autoscalerChips(ctx);
  const analysed = analysisLine(status.lastAnalysis?.timestamp, status.lastAnalysis?.analysisWindow);
  const targetNamespace = target.namespace && target.namespace !== tailoring.metadata.namespace ? `${target.namespace}/` : '';
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[12.5px] text-muted-foreground">
      <span className="flex min-w-0 max-w-full items-baseline gap-1.5">
        <span className="shrink-0 text-subtle">{target.kind || 'Workload'}</span>
        <span className="min-w-0 truncate font-mono text-foreground" title={`${targetNamespace}${target.name}`}>
          {targetNamespace}
          {target.name}
        </span>
      </span>
      {tailoring.metadata.namespace && (
        <span className="min-w-0 truncate">
          namespace <span className="font-mono text-foreground">{tailoring.metadata.namespace}</span>
        </span>
      )}
      {chips.length > 0 ? (
        chips.map((chip, i) => (
          <Pill key={`${chip.text}-${i}`} tone={CHIP_TONE[chip.kind] ?? 'neutral'} className="max-w-full truncate">
            {chip.text}
          </Pill>
        ))
      ) : (
        <Pill>{ctx.scalingReported || status.autoscalers ? 'No autoscaler' : 'Autoscalers not reported'}</Pill>
      )}
      {fitProfileRef?.name && (
        <span className="min-w-0 truncate">
          fit profile <span className="font-mono text-foreground">{fitProfileRef.name}</span>
          {strategy && <span className="text-subtle"> · {strategy}</span>}
        </span>
      )}
      {analysed && <span className="text-subtle">{analysed}</span>}
      {status.prState && (
        <span className="ml-auto flex items-center gap-1.5">
          <Pill tone={PR_TONE[status.prState] ?? 'neutral'}>
            <GitPullRequest />
            {statusChangeLabel(status)} {status.prState}
          </Pill>
          {webUrl(status.prUrl) && (
            <a href={webUrl(status.prUrl)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
              <ExternalLink className="h-3.5 w-3.5" />
              View
            </a>
          )}
        </span>
      )}
    </div>
  );
}

function lastAnalysisReasons(ctx: AutoscalerContext, containers: ContainerResources[], tailoring: Tailoring, fitProfile?: FitProfile): string[] {
  const reasons: string[] = [];
  const name = tailoring.spec.fitProfileRef?.name;
  const strategy = fitProfile?.spec?.strategy?.trim();
  if (name) reasons.push(`Fit profile ${name}${strategy ? `, ${strategy} strategy` : ''}.`);
  for (const c of ctx.scaling?.containers ?? []) {
    for (const r of [c.cpu?.reason, c.memory?.reason]) if (r) reasons.push(containers.length > 1 ? `${c.name}: ${r}` : r);
  }
  if (ctx.scaling?.reason) reasons.push(ctx.scaling.reason);
  if (tailoring.status.message) reasons.push(tailoring.status.message);
  return [...new Set(reasons)].slice(0, 5);
}

const rangeOf = (points: UsagePoint[]) =>
  points.length > 0 ? { lo: Math.min(...points.map((p) => p.value)), hi: Math.max(...points.map((p) => p.value)) } : undefined;

export default function TailoringDetail() {
  const { namespace, name } = useParams<{ namespace: string; name: string }>();

  const { data: tailoring, isLoading, error } = useQuery<Tailoring>({
    queryKey: ['tailoring', namespace, name],
    queryFn: () => apiClient.getTailoring(namespace!, name!),
    enabled: !!namespace && !!name,
  });

  const fitProfileName = tailoring?.spec?.fitProfileRef?.name;
  const fitProfileNamespace = tailoring?.spec?.fitProfileRef?.namespace || tailoring?.metadata?.namespace || 'default';
  const { data: fitProfile } = useQuery<FitProfile>({
    queryKey: ['fitprofile', fitProfileNamespace, fitProfileName],
    queryFn: () => apiClient.getFitProfile(fitProfileNamespace, fitProfileName!),
    enabled: !!fitProfileName,
  });

  const embedded = tailoring ? embeddedExplanation(tailoring) : undefined;
  const hasAnalysis = !!tailoring?.status.lastAnalysis;
  const explanationQ = useQuery({
    queryKey: ['tailoring-explanation', namespace, name, tailoring?.status.lastAnalysis?.timestamp],
    queryFn: () => apiClient.getTailoringExplanation(namespace!, name!),
    enabled: !!tailoring && hasAnalysis && !embedded,
    retry: (count, err) => !(err instanceof EndpointUnavailableError) && count < 1,
    staleTime: 60_000,
  });
  const explanation = embedded ?? explanationQ.data;
  const explanationUnavailable = !embedded && explanationQ.error instanceof EndpointUnavailableError;

  const containers = tailoring ? containerResources(tailoring) : [];
  const target = tailoring ? tailoringMetricsTarget(tailoring) : undefined;
  const observedNames = [...containers]
    .sort((a, b) => (b.current.cpuRequest ?? b.recommended.cpuRequest ?? 0) - (a.current.cpuRequest ?? a.recommended.cpuRequest ?? 0))
    .slice(0, OBSERVED_CONTAINERS)
    .map((c) => c.name);
  const maxQueries = useQueries({
    queries: observedNames.map((c) => ({ ...usageQueryOptions(target!, c, 'cpu', 'max'), enabled: !!target })),
  });
  const avgQueries = useQueries({
    queries: observedNames.map((c, i) => ({
      ...usageQueryOptions(target!, c, 'cpu', 'avg'),
      enabled: !!target && supportsAggregation(maxQueries[i]?.data),
    })),
  });

  const crumbs = [{ label: 'Tailorings', to: '/tailorings' }, { label: name ?? '' }];

  if (isLoading) {
    return (
      <>
        <PageHeader crumbs={crumbs} />
        <PageLoading label="Loading Tailoring" />
      </>
    );
  }

  if (error || !tailoring || !target) {
    return (
      <>
        <PageHeader crumbs={crumbs} />
        <PageBody>
          <EmptyState icon={<AlertCircle className="text-bad" />} title="Tailoring Not Found">
            {error instanceof Error ? error.message : 'The requested tailoring could not be found'}
            <div className="mt-3">
              <Link to="/tailorings" className="text-primary hover:underline">
                Back to Tailorings
              </Link>
            </div>
          </EmptyState>
        </PageBody>
      </>
    );
  }

  const ctx = autoscalerContext(tailoring.status);
  const observed = new Map<string, ObservedUsage>();
  observedNames.forEach((c, i) => {
    const max = pointsFor(maxQueries[i]?.data, 'max');
    const avg = pointsFor(avgQueries[i]?.data, 'avg');
    observed.set(c, {
      maxCpu: peak(max)?.value,
      busiestMedianCpu: median(max.map((p) => p.value)),
      averageMedianCpu: median(avg.map((p) => p.value)),
    });
  });

  const hpa = ctx.horizontal.find((h) => h.targets.some((t) => t.resource === 'cpu' && t.percent !== undefined));
  const projected =
    containers.length === 1 && hpa && observedNames.length === 1
      ? rangeOf(
          projectPods({
            avg: pointsFor(avgQueries[0]?.data, 'avg'),
            pods: maxQueries[0]?.data?.podCount ?? [],
            request: containers[0].recommended.cpuRequest,
            targetPercent: hpa.targets.find((t) => t.resource === 'cpu')?.percent,
            min: hpa.min,
            max: hpa.max,
          }),
        )
      : undefined;

  const profile = profileRecommendation(tailoring, fitProfile);
  const strategy = profile?.applied ? `sized with the recommended ${profile.recommended?.strategy} strategy` : fitProfile?.spec?.strategy?.trim();
  const groups = recommendationGroups({ containers, explanation, ctx, fitProfile, fitProfileName });
  const counted = countedPods(ctx);
  const changes = changeHistory(tailoring);
  const signals = containerSignals(tailoring);
  const confidence = recommendationConfidence(tailoring);
  const status = statusWarnings(tailoring);
  const warnings = [...status, ...safetyWarnings(signals), ...confidenceWarning(confidence), ...summaryWarnings(containers, observed)];
  const shortage = tailoring.status.conditions?.find((c) => c.type === 'UnderProvisioned' && c.status === 'True')?.message;
  const limitWarnings = new Set(
    containers.filter((c) => {
      const max = observed.get(c.name)?.maxCpu;
      return c.recommended.cpuLimit !== undefined && max !== undefined && c.recommended.cpuLimit < max;
    }).map((c) => c.name),
  );

  return (
    <>
      <PageHeader
        crumbs={crumbs}
        actions={
          tailoring.spec.paused ? (
            <Pill tone="warn">
              <Pause /> Paused
            </Pill>
          ) : undefined
        }
      />
      <PageBody>
        <DetailHeader tailoring={tailoring} ctx={ctx} strategy={strategy} />
        <DeployedBy view={gitOpsView(tailoring.status.gitOps)} />
        {!tailoring.status.lastAnalysis ? (
          <>
            {status.length > 0 && (
              <div className="rounded-lg border border-border bg-card px-5 py-3">
                <WarningList warnings={status} />
              </div>
            )}
            <EmptyState icon={<Scissors />} title="No Analysis Available">
              Recommendations will appear here once the controller has analyzed this workload.
            </EmptyState>
            <TailoringGPUs tailoring={tailoring} />
          </>
        ) : (
          <>
            <SummaryCard
              verdict={withProvisioning(verdict(containers, ctx), tailoring)}
              tiles={summaryTiles(containers, ctx, projected)}
              saving={savingEstimate(containers, ctx, tailoring.status.lastAnalysis.savingsEstimate)}
              warnings={warnings}
            />
            <TailoringGPUs tailoring={tailoring} />
            {confidence && <ConfidenceCard view={confidence} />}
            {signals && <SafetySignalsCard signals={signals} evidence={shortage} />}
            <AutoscalingFitSection
              model={autoscalingFitModel(ctx, containers, explanation?.autoscalingFit)}
              conflicts={ctx.conflicts}
              shift={ctx.shift}
              loading={explanationQ.isLoading}
              note={
                explanationUnavailable
                  ? AUTOSCALING_UNAVAILABLE_NOTE
                  : !embedded && explanationQ.error
                    ? `Could not load autoscaling suggestions: ${errorMessage(explanationQ.error)}`
                    : explanation
                      ? (explanation.containers.length === 0 && explanation.reason) || NO_SUGGESTION_NOTE
                      : AUTOSCALING_UNAVAILABLE_NOTE
              }
            />
            {profile && <ProfileRecommendationCard view={profile} />}
            <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
              <RecommendationCard
                groups={groups}
                totals={workloadTotals(containers, counted?.pods)}
                totalsAt={counted?.at}
                limitWarnings={limitWarnings}
                vpa={ctx.scaling?.vpa ?? []}
              />
              <CalculationCard
                containers={containers.map((c) => c.name)}
                explanation={explanation}
                loading={!embedded && explanationQ.isLoading}
                unavailable={explanationUnavailable}
                error={!embedded && explanationQ.error && !explanationUnavailable ? errorMessage(explanationQ.error) : undefined}
                onRetry={() => explanationQ.refetch()}
                hideAveragePerPod={!hasHorizontalScaler(ctx)}
                reasons={lastAnalysisReasons(ctx, containers, tailoring, fitProfile)}
              />
            </div>
            <UsageSection target={target} containers={containers} ctx={ctx} />
          </>
        )}
        {changes.length > 0 && <ChangeHistoryCard changes={changes} />}
      </PageBody>
    </>
  );
}
