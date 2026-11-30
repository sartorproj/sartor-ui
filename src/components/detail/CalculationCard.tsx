import { useState } from 'react';
import type { RecommendationExplanation } from '@/lib/api';
import type { Resource } from '@/lib/resourceUnits';
import {
  BASIS_KEY_TEXT,
  NEWER_SERVER_NOTE,
  RESOURCE_LABELS,
  basesIn,
  explanationFor,
  stepViews,
  type StepView,
} from '@/lib/tailoringDetail';
import { Button } from '../ui/button';
import { BasisTag, CompactSelect, InlineNote, Section, Segmented } from './primitives';

export const CALCULATION_UNAVAILABLE_NOTE = `How the recommendation was calculated: ${NEWER_SERVER_NOTE.charAt(0).toLowerCase()}${NEWER_SERVER_NOTE.slice(1)}`;

const RESOURCE_OPTIONS = [
  { value: 'cpu', label: 'CPU' },
  { value: 'memory', label: 'Memory' },
] as const;

export function StepList({ steps }: { steps: StepView[] }) {
  return (
    <ol className="min-w-0">
      {steps.map((s) => (
        <li key={s.key} className="flex gap-4 border-t border-border py-3 first:border-0 first:pt-0">
          <span aria-hidden className="grid h-6 w-6 shrink-0 place-items-center rounded-full border border-border bg-muted font-mono text-[11px] text-foreground">
            {s.n}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="sr-only">Step {s.n}: </span>
              <span className="font-medium text-foreground [overflow-wrap:anywhere]">{s.label}</span>
              {s.basis && <BasisTag basis={s.basis} />}
            </div>
            {(s.formula || s.result) && (
              <div className="mt-1 font-mono text-[13px] text-muted-foreground [overflow-wrap:anywhere]">
                {s.formula}
                {s.formula && s.result && <span className="text-subtle"> = </span>}
                {s.result && <span className="font-medium text-foreground">{s.result}</span>}
              </div>
            )}
            {s.note && <div className="mt-1 text-[12px] text-subtle">{s.note}</div>}
          </div>
        </li>
      ))}
    </ol>
  );
}

export interface CalculationCardProps {
  containers: string[];
  explanation?: RecommendationExplanation;
  loading?: boolean;
  /** The server has no explanation endpoint. */
  unavailable?: boolean;
  error?: string;
  onRetry?: () => void;
  hideAveragePerPod: boolean;
  /** What the last analysis reported instead, for an older server. */
  reasons: string[];
}

export function CalculationCard({ containers, explanation, loading, unavailable, error, onRetry, hideAveragePerPod, reasons }: CalculationCardProps) {
  const [picked, setPicked] = useState<string | undefined>(undefined);
  const [resource, setResource] = useState<Resource>('cpu');
  const container = picked !== undefined && containers.includes(picked) ? picked : containers[0];
  const ready = !!explanation && !unavailable && !error;
  const steps = ready && container !== undefined ? stepViews(explanationFor(explanation, container)?.[resource] ?? [], resource, { hideAveragePerPod }) : [];
  const bases = basesIn(steps);

  return (
    <Section
      id="calculation"
      title="How it was calculated"
      description="Each number says which pods it comes from."
      actions={
        ready && (
          <>
            {containers.length > 1 && <CompactSelect label="Container" value={container ?? ''} options={containers} onChange={setPicked} />}
            <Segmented label="Resource" options={RESOURCE_OPTIONS} value={resource} onChange={setResource} />
          </>
        )
      }
    >
      {loading ? (
        <p className="text-[13px] text-subtle">Loading the calculation…</p>
      ) : unavailable ? (
        <div className="space-y-3">
          <InlineNote>{CALCULATION_UNAVAILABLE_NOTE}</InlineNote>
          {reasons.length > 0 && (
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-subtle">What the last analysis reported</p>
              <ul className="mt-1 space-y-1 text-[12.5px] text-muted-foreground">
                {reasons.map((r, i) => (
                  <li key={i} className="[overflow-wrap:anywhere]">
                    {r}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      ) : error ? (
        <div role="alert" className="space-y-2 text-[13px]">
          <p className="text-bad [overflow-wrap:anywhere]">Could not load the calculation: {error}</p>
          {onRetry && (
            <Button variant="outline" size="sm" className="h-7 text-xs" onClick={onRetry}>
              Retry
            </Button>
          )}
        </div>
      ) : steps.length === 0 ? (
        <p className="text-[13px] text-subtle">
          The last analysis has no {RESOURCE_LABELS[resource]} steps
          {container !== undefined && (
            <>
              {' '}
              for container <span className="font-mono [overflow-wrap:anywhere]">{container || '(unnamed)'}</span>
            </>
          )}
          .
        </p>
      ) : (
        <>
          {bases.length > 0 && (
            <div className="mb-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-subtle">
              Key:
              {bases.map((b) => (
                <span key={b} className="inline-flex items-center gap-1.5">
                  <BasisTag basis={b} />
                  {BASIS_KEY_TEXT[b]}
                </span>
              ))}
            </div>
          )}
          <StepList steps={steps} />
        </>
      )}
    </Section>
  );
}
