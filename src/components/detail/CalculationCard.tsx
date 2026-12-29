import { useState } from 'react';
import type { RecommendationExplanation, ValueDerivation } from '@/lib/api';
import { formatResource, parseResource, type Resource } from '@/lib/resourceUnits';
import {
  BASIS_KEY_TEXT,
  NEWER_SERVER_NOTE,
  RESOURCE_LABELS,
  basesIn,
  explanationFor,
  otherChecks,
  stepViews,
  type StepView,
} from '@/lib/tailoringDetail';
import { Button } from '../ui/button';
import { BasisTag, CompactSelect, InlineNote, Section, Segmented, WarningList } from './primitives';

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

const KIND_LABELS = { request: 'Request', limit: 'Limit' } as const;

function Derivation({ kind, resource, derivation, hideAveragePerPod }: { kind: 'request' | 'limit'; resource: Resource; derivation?: ValueDerivation; hideAveragePerPod: boolean }) {
  const steps = stepViews(derivation?.steps ?? [], { hideAveragePerPod });
  const value = parseResource(derivation?.value);
  return (
    <section aria-label={`${RESOURCE_LABELS[resource]} ${kind}`} className="min-w-0">
      <h3 className="mb-2 flex flex-wrap items-baseline gap-x-2 text-[12px] font-semibold uppercase tracking-wider text-subtle">
        {RESOURCE_LABELS[resource]} {KIND_LABELS[kind].toLowerCase()}
        <span className="font-mono text-[13px] normal-case tracking-normal text-foreground">
          {value !== undefined ? formatResource(resource, value) : 'not recommended'}
        </span>
      </h3>
      {steps.length > 0 ? (
        <StepList steps={steps} />
      ) : (
        <p className="text-[12.5px] text-subtle [overflow-wrap:anywhere]">{derivation?.reason ?? `The last analysis recorded no steps for the ${kind}.`}</p>
      )}
    </section>
  );
}

export function CalculationCard({ containers, explanation, loading, unavailable, error, onRetry, hideAveragePerPod, reasons }: CalculationCardProps) {
  const [picked, setPicked] = useState<string | undefined>(undefined);
  const [resource, setResource] = useState<Resource>('cpu');
  const container = picked !== undefined && containers.includes(picked) ? picked : containers[0];
  const ready = !!explanation && !unavailable && !error;
  const entry = ready && container !== undefined ? explanationFor(explanation, container) : undefined;
  const res = entry?.[resource];
  const checks = ready && container !== undefined ? otherChecks(explanation, container, resource) : [];
  const alsoWarned = ready ? containers.filter((c) => c !== container && (explanationFor(explanation, c)?.warnings.length ?? 0) > 0) : [];
  const bases = basesIn(stepViews([...(res?.request.steps ?? []), ...(res?.limit.steps ?? [])], { hideAveragePerPod }));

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
      ) : !res ? (
        <p className="text-[13px] text-subtle [overflow-wrap:anywhere]">
          {explanation?.containers.length === 0 && explanation.reason ? (
            explanation.reason
          ) : (
            <>
              The last analysis has no calculation
              {container !== undefined && (
                <>
                  {' '}
                  for container <span className="font-mono">{container || '(unnamed)'}</span>
                </>
              )}
              .
            </>
          )}
        </p>
      ) : (
        <>
          <WarningList warnings={(entry?.warnings ?? []).map((w, i) => ({ key: `${i}`, title: '', detail: w }))} className="mb-4" />
          {alsoWarned.length > 0 && (
            <p className="mb-4 text-[12px] text-muted-foreground [overflow-wrap:anywhere]">
              There are also warnings for container <span className="font-mono text-foreground">{alsoWarned.map((c) => c || '(unnamed)').join(', ')}</span>.
            </p>
          )}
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
          <div className="space-y-5">
            <Derivation kind="request" resource={resource} derivation={res.request} hideAveragePerPod={hideAveragePerPod} />
            <Derivation kind="limit" resource={resource} derivation={res.limit} hideAveragePerPod={hideAveragePerPod} />
          </div>
          {res.reason && <p className="mt-4 border-t border-border pt-3 text-[12px] text-muted-foreground [overflow-wrap:anywhere]">{res.reason}</p>}
          {checks.length > 0 && (
            <section aria-label="Other checks" className="mt-4 border-t border-border pt-3">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-subtle">Other checks</h3>
              <ul className="mt-1 space-y-1 text-[12px] text-muted-foreground">
                {checks.map((c) => (
                  <li key={c} className="[overflow-wrap:anywhere]">
                    {c}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </Section>
  );
}
