import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { ErrorNote } from '@/components/AnalyticsNotes';
import { CodeBlock } from '@/components/CopyButton';
import { Page } from '@/components/Page';
import { Loading } from '@/components/State';
import { StepPanel } from '@/components/Steps';
import { Button } from '@/components/ui/button';
import { nextStep, startSentence, startSteps, type StartStep } from '@/lib/firstStart';
import { useServer } from '@/lib/server';
import { isProblem } from '@/lib/v2/client';
import { clustersQuery, discoveryQuery, savingsQuery, settingsQuery } from '@/lib/v2/queries';

const FAST_MS = 10_000;

function useStart() {
  const { info } = useServer();
  const looks = !!info && !info.missing.some((m) => m.feature === 'discovery');
  const clusters = useQuery({ ...clustersQuery(), refetchInterval: FAST_MS });
  const settings = useQuery({ ...settingsQuery(), refetchInterval: FAST_MS });
  const { data: savings } = useQuery({ ...savingsQuery([]), refetchInterval: FAST_MS });
  const scans = useQuery({ ...discoveryQuery(), enabled: looks, refetchInterval: FAST_MS });
  const noAtelier = isProblem(settings.error, 'atelier_not_found');
  const known = settings.data ?? (noAtelier ? null : undefined);
  // The scans are the slowest part, and an older server has none.
  const waits = looks && scans.isLoading;
  const steps = info && clusters.data && known !== undefined && !waits ? startSteps({ info, clusters: clusters.data.items, settings: known, scans: scans.data?.items, counts: savings?.tailorings }) : undefined;
  return { steps, error: clusters.error ?? (noAtelier ? undefined : settings.error), retry: () => void Promise.all([clusters.refetch(), settings.refetch()]) };
}

function Step({ step, number, now }: { step: StartStep; number: number; now: boolean }) {
  const { run, link } = step;
  return (
    <StepPanel number={number} title={step.title} state={step.state}>
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <p className="min-w-0 max-w-[70ch] flex-1 basis-72 text-muted-foreground [overflow-wrap:anywhere]">{step.text}</p>
        {link && (
          <Button asChild variant={now && !run ? 'default' : 'outline'}>
            <Link to={link.to}>{link.label}</Link>
          </Button>
        )}
      </div>
      {run && (
        <details open={now} className="mt-2">
          <summary className="w-fit cursor-pointer select-none py-1 text-13 font-medium text-primary hover:underline">{run.label}</summary>
          <div className="mt-2 grid gap-2">
            {run.commands.map((command, i) => (
              <CodeBlock key={i} text={command} what={`${run.label}, command ${i + 1}`} />
            ))}
            {run.note && <p className="text-13 text-muted-foreground">{run.note}</p>}
          </div>
        </details>
      )}
    </StepPanel>
  );
}

export function StartSteps({ steps }: { steps: StartStep[] }) {
  const next = nextStep(steps);
  return (
    <ol aria-label="Set up Sartor" className="grid gap-3">
      {steps.map((step, i) => (
        <li key={step.id}>
          <Step step={step} number={i + 1} now={step === next} />
        </li>
      ))}
    </ol>
  );
}

/** Home until there is something to show (see `isFresh`): what works already, and the one thing to do next. */
export function FirstStart() {
  const { steps, error, retry } = useStart();
  return (
    <Page title="Set up Sartor" sentence={steps && startSentence(steps)}>
      <div className="grid max-w-4xl gap-4">{steps ? <StartSteps steps={steps} /> : error ? <ErrorNote error={error} what="what is set up" onRetry={retry} /> : <Loading what="what is set up" />}</div>
    </Page>
  );
}
