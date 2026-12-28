import { patternLabel, type ProfileRecommendationView, type ProfileSettings } from '@/lib/profileRecommendation';
import { cn } from '@/lib/utils';
import { Eyebrow, Pill } from '../ops';
import { Section } from './primitives';

function Settings({ title, settings, highlight }: { title: string; settings: ProfileSettings; highlight?: boolean }) {
  return (
    <div className={cn('min-w-0 rounded-md border px-3 py-2', highlight ? 'border-info/30 bg-info/[0.06]' : 'border-border')}>
      <div className="text-[11px] text-subtle">{title}</div>
      <div className="mt-0.5 flex min-w-0 flex-wrap items-baseline gap-x-2 text-[12.5px]">
        <span className={cn('font-mono font-semibold [overflow-wrap:anywhere]', highlight ? 'text-info' : 'text-foreground')}>
          {settings.profile ?? settings.strategy ?? 'not reported'}
        </span>
        {settings.profile && settings.strategy && <span className="text-subtle">{settings.strategy}</span>}
      </div>
      {settings.strategy && (
        <div className="mt-0.5 text-[11.5px] text-muted-foreground [overflow-wrap:anywhere]">
          {settings.parameters.join(' · ') || 'strategy defaults'}
        </div>
      )}
    </div>
  );
}

function Confidence({ value }: { value: number }) {
  return (
    <div className="shrink-0 border-border md:w-[180px] md:border-l md:pl-6">
      <Eyebrow id="profile-confidence">Confidence</Eyebrow>
      <div className="mt-1 font-mono text-2xl tabular-nums text-foreground">{value}%</div>
      <div
        role="meter"
        aria-labelledby="profile-confidence"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={value}
        className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted"
      >
        <div className="h-full rounded-full bg-info" style={{ width: `${value}%` }} />
      </div>
      <div className="mt-1.5 text-[11px] text-subtle">that the pattern is right</div>
    </div>
  );
}

/** Which strategy settings suit the workload's usage pattern, how certain that is, and the evidence. */
export function ProfileRecommendationCard({ view }: { view: ProfileRecommendationView }) {
  const { recommended, applied } = view;
  return (
    <Section
      id="profile-recommendation"
      title="Fit profile"
      description="The strategy that suits how this workload uses CPU and memory."
      actions={
        <>
          <span className="text-[12px] text-subtle">Usage pattern</span>
          <Pill tone={view.pattern === 'constrained' ? 'warn' : view.pattern === 'unknown' ? 'neutral' : 'info'}>{patternLabel(view.pattern)}</Pill>
        </>
      }
    >
      <div className="flex flex-col gap-4 md:flex-row md:items-start">
        <div className="min-w-0 flex-1">
          <h3 className="text-[15px] font-semibold text-foreground [overflow-wrap:anywhere]">{view.headline}</h3>
          {view.reason && <p className="mt-1 max-w-[900px] text-[13px] text-muted-foreground [overflow-wrap:anywhere]">{view.reason}</p>}
          <div className={cn('mt-3 grid max-w-[760px] gap-3', recommended && 'sm:grid-cols-2')}>
            <Settings title={applied ? 'Referenced, now the fallback' : 'In use'} settings={view.active} />
            {recommended && <Settings title={applied ? 'In use' : 'Recommended'} settings={recommended} highlight />}
          </div>
          {view.next && <p className="mt-2.5 text-[12px] text-subtle [overflow-wrap:anywhere]">{view.next}</p>}
        </div>
        {view.confidence !== undefined && <Confidence value={view.confidence} />}
      </div>
      {view.evidence.length > 0 && (
        <div className="mt-4 border-t border-border pt-3">
          <h3>
            <Eyebrow>Evidence</Eyebrow>
          </h3>
          <dl className="mt-1.5 grid gap-x-8 lg:grid-cols-2">
            {view.evidence.map((e, i) => (
              <div key={i} className="flex items-baseline justify-between gap-4 border-b border-border/60 py-1.5 text-[12.5px]">
                <dt className="min-w-0 text-muted-foreground [overflow-wrap:anywhere]">{e.label}</dt>
                <dd className={cn('shrink-0 font-mono tabular-nums', e.unknown ? 'text-warn' : 'text-foreground')}>{e.unknown ? 'no metrics' : e.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </Section>
  );
}
