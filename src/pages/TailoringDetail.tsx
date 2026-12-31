import { useInfiniteQuery, useQueries, useQuery } from '@tanstack/react-query';
import { Link, useParams, useSearchParams } from 'react-router';
import { AlertCircle, ExternalLink, GitPullRequest, Hourglass, Pause, Scissors } from 'lucide-react';
import {
  embeddedExplanation,
  EXPLANATION_NOT_RECORDED,
  type Tailoring,
  type UsagePoint,
} from '@/lib/api';
import { ClusterNotes } from '@/components/ClusterNotes';
import { EmptyState, PageBody, PageHeader, PageLoading, Pill, type PillTone } from '@/components/ops';
import { SummaryCard } from '@/components/detail/SummaryCard';
import { InlineNote, WarningList } from '@/components/detail/primitives';
import { NodeBlockersCard } from '@/components/detail/NodeBlockersCard';
import { WorkloadSettings } from '@/components/detail/WorkloadSettings';
import { scalingTargetsView } from '@/lib/scalingTargets';
import { ScalingTargetsCard } from '@/components/detail/ScalingTargetsCard';
import { ScalingForecastCard } from '@/components/detail/ScalingForecastCard';
import { AutoscalingFitSection, NO_SUGGESTION_NOTE } from '@/components/detail/AutoscalingFitSection';
import { ChangeHistoryCard } from '@/components/detail/ChangeHistoryCard';
import { ConfidenceCard } from '@/components/detail/ConfidenceCard';
import { ProfileRecommendationCard } from '@/components/detail/ProfileRecommendationCard';
import { PullRequestWarning } from '@/components/detail/PullRequestWarning';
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
  type ObservedUsage,
} from '@/lib/tailoringDetail';
import { changeHistory, webUrl } from '@/lib/changeHistory';
import { confidenceWarning, recommendationConfidence } from '@/lib/confidence';
import { containerSignals, safetyWarnings, withProvisioning } from '@/lib/provisioning';
import { changeRequestLabel } from '@/lib/fleet';
import { gitOpsView, statusChangeLabel } from '@/lib/gitops';
import { profileRecommendation } from '@/lib/profileRecommendation';
import { statusWarnings } from '@/lib/statusWarnings';
import { isComing } from '@/lib/effective';
import { workloadPath, withClusters, type WorkloadRef } from '@/lib/paths';
import { useSelectedClusters, useServer } from '@/lib/server';
import { changeRecord, fitProfile as toFitProfile, tailoringOf, workloadRef } from '@/lib/v2/adapters';
import { isFinal, isProblem, ProblemError, type Schemas } from '@/lib/v2/client';
import { changesQuery, effectiveSettingsQuery, fitProfileQuery, recommendationQuery, workloadQuery } from '@/lib/v2/queries';
import { Button } from '@/components/ui/button';
import { median, peak, pointsFor, projectPods, supportsAggregation } from '@/lib/usageSeries';

/** The summary warnings read the CPU series of at most this many containers, the largest first. */
const OBSERVED_CONTAINERS = 6;

const CHIP_TONE: Record<string, PillTone> = { HPA: 'hpa', KEDA: 'keda', VPA: 'vpa' };
const PR_TONE: Record<string, PillTone> = { merged: 'good', open: 'info', closed: 'bad' };

function DetailHeader({ cluster, tailoring, ctx, strategy, hasTailoring }: { /** Undefined when there is only one. */ cluster?: string; tailoring: Tailoring; ctx: AutoscalerContext; strategy?: string; hasTailoring: boolean }) {
  const { target, fitProfileRef } = tailoring.spec;
  const { status } = tailoring;
  const chips = autoscalerChips(ctx);
  const analysed = analysisLine(status.lastAnalysis?.timestamp, status.lastAnalysis?.analysisWindow);
  const targetNamespace = target.namespace && target.namespace !== tailoring.metadata.namespace ? `${target.namespace}/` : '';
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[12.5px] text-muted-foreground">
      <span className="flex min-w-0 max-w-full items-baseline gap-1.5">
        <span className="shrink-0 text-subtle">{target.kind || 'Workload'}</span>
        <span className="min-w-0 truncate font-mono text-foreground" title={`${targetNamespace}${target.name}${target.component ? `/${target.component}` : ''}`}>
          {targetNamespace}
          {target.name}
          {target.component && `/${target.component}`}
        </span>
      </span>
      {cluster && (
        <span className="min-w-0 max-w-full truncate" title={cluster}>
          cluster <span className="font-mono text-foreground">{cluster}</span>
        </span>
      )}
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
      {!hasTailoring && (
        <span className="min-w-0 truncate">
          sized by its policies{strategy && <span className="text-subtle"> · {strategy} strategy</span>}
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

const rangeOf = (points: UsagePoint[]) =>
  points.length > 0 ? { lo: Math.min(...points.map((p) => p.value)), hi: Math.max(...points.map((p) => p.value)) } : undefined;

/** Which of the workloads that fit the address is meant, or why there is none. */
function WorkloadProblem({ error, workload, onRetry }: { error: unknown; workload: WorkloadRef; onRetry: () => void }) {
  const [selected] = useSelectedClusters();
  if (isProblem(error, 'ambiguous_workload') && error.choices.length > 0) {
    const pathOf = (choice: string) => workloadPath(choice.startsWith(`${workload.kind}.`) ? { ...workload, kind: choice } : { ...workload, component: choice });
    return (
      <EmptyState icon={<Scissors />} title="Which one do you mean?">
        <ul className="mt-2 space-y-1">
          {error.choices.map((choice) => (
            <li key={choice}>
              <Link to={withClusters(pathOf(choice), selected)} className="font-mono text-primary hover:underline [overflow-wrap:anywhere]">
                {choice}
              </Link>
            </li>
          ))}
        </ul>
      </EmptyState>
    );
  }
  const missing = error instanceof ProblemError && error.status === 404;
  return (
    <EmptyState icon={<AlertCircle className="text-bad" />} title={missing ? 'Workload Not Found' : 'Could not load the workload'}>
      <p className="[overflow-wrap:anywhere]">{errorMessage(error)}</p>
      <div className="mt-3 flex items-center justify-center gap-4">
        {!isFinal(error) && (
          <Button variant="outline" size="sm" onClick={onRetry}>
            Retry
          </Button>
        )}
        <Link to={withClusters('/tailorings', selected)} className="text-primary hover:underline">
          Back to the workloads
        </Link>
      </div>
    </EmptyState>
  );
}

/** Pull requests that were open when Sartor stopped analyzing the workload. */
function UnfollowedChanges({ changes, coming }: { changes: Schemas['Change'][]; coming: boolean }) {
  // After a Tailoring was replaced, two changes can have the same pull request.
  const open = [...new Map(changes.filter((c) => c.phase === 'opened').map((c) => [c.url ?? c.id, c])).values()];
  return open.map((c) => (
    <InlineNote key={c.id}>
      <Link to={`/changes/${encodeURIComponent(c.id)}`} className="text-primary hover:underline">
        {changeRequestLabel({ provider: c.provider ?? '', number: c.number ?? 0 })}
      </Link>{' '}
      was open when Sartor last looked. {coming ? 'Sartor goes on with it once it analyzes the workload.' : "Sartor doesn't follow it any more, so merge or close it yourself."}
    </InlineNote>
  ));
}

/** A workload without a Tailoring has no recommendation here, but policies and an override can apply to it. */
function PlainWorkload(props: { error: unknown; workload: WorkloadRef; onRetry: () => void }) {
  const { workload } = props;
  const { data, isPending } = useQuery(effectiveSettingsQuery(workload));
  const { data: changes } = useInfiniteQuery(changesQuery(workload));
  if (isPending) return <p role="status" className="text-[13px] text-muted-foreground">Loading the settings…</p>;
  if (!data) return <WorkloadProblem {...props} />;
  return (
    <>
      <p className="text-[12.5px] text-muted-foreground [overflow-wrap:anywhere]">
        {data.workload.kind} <span className="font-mono text-foreground">{data.workload.namespace}/{data.workload.name}</span> in cluster <span className="font-mono text-foreground">{data.workload.cluster}</span>
        {!data.tailoring && '. It has no Tailoring.'}
      </p>
      {isComing(data) && (
        <EmptyState icon={<Hourglass />} title="Recommendations are still coming">
          A policy selects this workload, but Sartor hasn&apos;t started to analyze it. New workloads are added step by step, so it can take a while when there are many. This page updates by itself.
        </EmptyState>
      )}
      {!data.tailoring && <UnfollowedChanges changes={changes?.pages.flatMap((page) => page.items) ?? []} coming={isComing(data)} />}
      <WorkloadSettings workload={workload} part="writes" />
      <WorkloadSettings workload={workload} part="settings" />
    </>
  );
}

export default function TailoringDetail() {
  const params = useParams<{ cluster: string; namespace: string; kind: string; name: string }>();
  const [searchParams] = useSearchParams();
  const [selected] = useSelectedClusters();
  const { info, showClusters } = useServer();
  const asked: WorkloadRef = {
    cluster: params.cluster ?? '',
    namespace: params.namespace ?? '',
    kind: params.kind ?? '',
    name: params.name ?? '',
    component: searchParams.get('component') || undefined,
  };

  const workloadQ = useQuery({ ...workloadQuery(asked), refetchInterval: 60_000 });
  const recommendationQ = useQuery({ ...recommendationQuery(asked), refetchInterval: 60_000 });
  const changesQ = useInfiniteQuery(changesQuery(asked));
  const workload = workloadQ.data;
  const recommendation = recommendationQ.data;
  const ref = workload?.tailoring;
  const tailoring = workload && recommendation && tailoringOf(workload, recommendation, info?.cluster);
  const target = workload && workloadRef(workload);

  const fitProfileName = workload?.fitProfile;
  const fitProfileRef = fitProfileName && workload?.fitProfileNamespace ? { cluster: asked.cluster, namespace: workload.fitProfileNamespace, name: fitProfileName } : undefined;
  const { data: fitProfile } = useQuery({ ...fitProfileQuery(fitProfileRef), select: toFitProfile, retry: false });

  const explanation = (tailoring && embeddedExplanation(tailoring)) ?? { containers: [], reason: EXPLANATION_NOT_RECORDED };

  const containers = tailoring ? containerResources(tailoring) : [];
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

  const crumbs = [
    { label: 'Workloads', to: withClusters('/tailorings', selected) },
    ...(showClusters ? [{ label: asked.cluster, to: withClusters('/tailorings', [asked.cluster]) }] : []),
    { label: ref?.name ?? asked.name },
  ];
  const error = workloadQ.data ? !recommendation && recommendationQ.error : workloadQ.error;

  if (!error && !tailoring) {
    return (
      <>
        <PageHeader crumbs={crumbs} />
        <PageLoading label="Loading the workload" />
      </>
    );
  }

  if (!tailoring || !target) {
    const retry = () => Promise.all([workloadQ.refetch(), recommendationQ.refetch()]);
    return (
      <>
        <PageHeader crumbs={crumbs} />
        <PageBody>
          {isProblem(error, 'not_found') ? <PlainWorkload error={error} workload={asked} onRetry={retry} /> : <WorkloadProblem error={error} workload={asked} onRetry={retry} />}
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

  const targets = workload && scalingTargetsView(workload, containers);
  const forecast = workload?.autoscaling?.forecast;
  const forecastCard = forecast && <ScalingForecastCard target={target} forecast={forecast} />;
  const profile = profileRecommendation(tailoring, fitProfile);
  const policyStrategy = ref ? undefined : (workload?.strategy ?? recommendation?.strategy);
  const strategy = !ref ? policyStrategy : profile?.applied ? `sized with the recommended ${profile.recommended?.strategy} strategy` : (fitProfile?.spec?.strategy ?? recommendation?.strategy)?.trim();
  const groups = recommendationGroups({ containers, explanation, ctx, fitProfile, fitProfileName, strategy: policyStrategy });
  const counted = countedPods(ctx);
  const records = changesQ.data?.pages.flatMap((page) => page.items).map(changeRecord) ?? [];
  const changes = changeHistory({ ...tailoring, status: { changes: records } as Tailoring['status'] });
  const database = info?.database === 'ready';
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
      <ClusterNotes clusters={[target.cluster]} />
      <PageBody>
        <DetailHeader cluster={showClusters ? target.cluster : undefined} tailoring={tailoring} ctx={ctx} strategy={strategy} hasTailoring={!!ref} />
        <PullRequestWarning text={tailoring.status.prWarning} />
        <DeployedBy view={gitOpsView(tailoring.status.gitOps)} />
        <WorkloadSettings workload={target} part="writes" containers={containers} signals={signals} />
        {!tailoring.status.lastAnalysis ? (
          <>
            {status.length > 0 && (
              <div className="rounded-lg border border-border bg-card px-5 py-3">
                <WarningList warnings={status} />
              </div>
            )}
            <EmptyState icon={ref ? <Scissors /> : <Hourglass />} title={ref ? 'No Analysis Available' : 'Recommendations are still coming'}>
              {ref ? 'Recommendations will appear here once this workload is analyzed.' : 'A policy selects this workload, and its first analysis is due. It can take a while when there are many. This page updates by itself.'}
            </EmptyState>
            {forecastCard}
            <TailoringGPUs tailoring={tailoring} />
          </>
        ) : (
          <>
            <SummaryCard
              verdict={withProvisioning(verdict(containers, ctx), tailoring)}
              tiles={summaryTiles(containers, ctx, projected)}
              saving={savingEstimate(containers, ctx)}
              warnings={warnings}
            />
            <TailoringGPUs tailoring={tailoring} />
            {confidence && <ConfidenceCard view={confidence} />}
            {signals && <SafetySignalsCard signals={signals} evidence={shortage} />}
            <AutoscalingFitSection
              model={autoscalingFitModel(ctx, containers, explanation?.autoscalingFit)}
              conflicts={ctx.conflicts}
              shift={ctx.shift}
              note={(explanation.containers.length === 0 && explanation.reason) || NO_SUGGESTION_NOTE}
            />
            {targets && <ScalingTargetsCard view={targets} />}
            {forecastCard}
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
                hideAveragePerPod={!hasHorizontalScaler(ctx)}
              />
            </div>
            <UsageSection target={target} containers={containers} ctx={ctx} />
          </>
        )}
        <NodeBlockersCard workload={target} />
        <WorkloadSettings workload={target} part="settings" />
        {(changes.length > 0 || !!changesQ.error) && (
          <ChangeHistoryCard
            changes={changes}
            kept={database ? 'Changes of the last 400 days are kept.' : 'The last 10 are kept.'}
            onMore={changesQ.hasNextPage ? () => changesQ.fetchNextPage() : undefined}
            loadingMore={changesQ.isFetchingNextPage}
            error={changesQ.error ? errorMessage(changesQ.error) : undefined}
          />
        )}
      </PageBody>
    </>
  );
}
