import { AutoscalingFitSection, NO_SUGGESTION_NOTE } from '@/components/detail/AutoscalingFitSection';
import { ScalingTargetsCard } from '@/components/detail/ScalingTargetsCard';
import { embeddedExplanation, EXPLANATION_NOT_RECORDED } from '@/lib/api';
import { scalingTargetsView } from '@/lib/scalingTargets';
import { autoscalingFitModel } from '@/lib/tailoringDetail';
import type { WorkloadView } from './view';

/** How the autoscalers and the recommendation work together. */
export function ScalingTab({ view: { workload, tailoring, containers, ctx } }: { view: WorkloadView }) {
  const explanation = embeddedExplanation(tailoring);
  const targets = scalingTargetsView(workload, containers);
  const note = explanation ? explanation.containers.length === 0 && explanation.reason : EXPLANATION_NOT_RECORDED;
  return (
    <>
      <AutoscalingFitSection model={autoscalingFitModel(ctx, containers, explanation?.autoscalingFit)} conflicts={ctx.conflicts} shift={ctx.shift} note={note || NO_SUGGESTION_NOTE} />
      {targets && <ScalingTargetsCard view={targets} />}
    </>
  );
}
