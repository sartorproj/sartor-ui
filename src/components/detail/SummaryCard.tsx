import { AlertTriangle } from 'lucide-react';
import { TONE_TEXT } from '@/lib/format';
import type { SavingEstimate, SummaryTile, SummaryWarning, Verdict } from '@/lib/tailoringDetail';
import { cn } from '@/lib/utils';
import { Eyebrow, Pill } from '../ops';

function Tile({ tile }: { tile: SummaryTile }) {
  return (
    <div className="min-w-0 bg-card px-5 py-3">
      <Eyebrow className="truncate" title={tile.label}>
        {tile.label}
      </Eyebrow>
      <div className="mt-1.5 flex min-w-0 flex-wrap items-baseline gap-x-2 font-mono tabular-nums">
        <span className={cn(tile.recommended !== undefined ? 'text-[15px] text-subtle' : 'text-xl text-foreground')}>{tile.current}</span>
        {tile.recommended !== undefined && (
          <>
            <span aria-hidden className="text-subtle">
              →
            </span>
            <span className="sr-only">to</span>
            <span className="text-xl text-foreground">{tile.recommended}</span>
          </>
        )}
      </div>
      <div className={cn('mt-0.5 text-[11.5px] [overflow-wrap:anywhere]', TONE_TEXT[tile.tone])}>{tile.detail}</div>
    </div>
  );
}

export function SummaryCard({
  verdict,
  tiles,
  saving,
  warnings,
}: {
  verdict: Verdict;
  tiles: SummaryTile[];
  saving?: SavingEstimate;
  warnings: SummaryWarning[];
}) {
  return (
    <section id="summary" aria-labelledby="summary-title" className="min-w-0 overflow-hidden rounded-lg border border-border bg-card">
      <div className="flex flex-col gap-4 px-5 pb-3 pt-4 md:flex-row md:items-start">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Pill tone={verdict.badge.tone}>{verdict.badge.label}</Pill>
            <span className="min-w-0 truncate text-[12px] text-subtle" title={verdict.scope}>
              {verdict.scope}
            </span>
          </div>
          <h2 id="summary-title" className="mt-2 text-[20px] font-semibold leading-tight text-foreground [overflow-wrap:anywhere]">
            {verdict.headline}
          </h2>
          {verdict.why && <p className="mt-1.5 max-w-[900px] text-[13.5px] text-muted-foreground">{verdict.why}</p>}
          {warnings.length > 0 && (
            <ul aria-label="Warnings" className="mt-2.5 flex flex-col gap-1 text-[12px]">
              {warnings.map((w) => (
                <li key={w.key} className={cn('flex items-start gap-2', w.severe ? 'text-bad' : 'text-warn')}>
                  <AlertTriangle aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span className="min-w-0 [overflow-wrap:anywhere]">
                    <b className="font-semibold">{w.title}</b>
                    <span className="text-muted-foreground">{w.detail}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
        {saving && (
          <div className="shrink-0 border-border md:border-l md:pl-6 md:text-right">
            <Eyebrow>{saving.lines.some((l) => l.tone === 'good') ? 'Estimated saving' : 'Estimated change'}</Eyebrow>
            {saving.lines.map((line, i) => (
              <div key={line.resource} className={cn('font-mono tabular-nums', i === 0 ? 'mt-1 text-2xl' : 'text-[12px]', TONE_TEXT[line.tone])}>
                {line.text}
              </div>
            ))}
            {saving.lines.length > 0 && <div className="mt-1 text-[11px] text-subtle">{saving.basis}</div>}
            {saving.serverText && (
              <div className="mt-1 text-[11px] text-muted-foreground">
                <span className="text-subtle">Server estimate: </span>
                <span className="font-mono">{saving.serverText}</span>
              </div>
            )}
          </div>
        )}
      </div>
      <div className="grid grid-cols-1 gap-px border-t border-border bg-border sm:grid-cols-2 lg:grid-cols-4">
        {tiles.map((t) => (
          <Tile key={t.key} tile={t} />
        ))}
      </div>
    </section>
  );
}
