import { useQuery } from '@tanstack/react-query';
import { AlertTriangle } from 'lucide-react';
import { apiClient, type TailoringSummary } from '@/lib/api';
import { autoscalerOverview, concurrencyLimiter, listAutoscalers, type AutoscalerOverview } from '@/lib/scaling';
import { Pill, type PillTone } from './ops';

const KIND_TONES: Record<string, PillTone> = { HPA: 'hpa', KEDA: 'keda', VPA: 'vpa' };

/** HPA / KEDA / VPA badges; unknown kinds are shown as reported. */
export function AutoscalerKindBadges({ kinds }: { kinds: string[] }) {
  return (
    <>
      {kinds.map((kind) => (
        <Pill key={kind} tone={Object.hasOwn(KIND_TONES, kind) ? KIND_TONES[kind] : 'neutral'} className="max-w-[8rem] truncate">
          {kind}
        </Pill>
      ))}
    </>
  );
}

export function conflictCountLabel(count: number): string {
  return `${count === 1 ? 'Autoscaler conflict' : `${count} autoscaler conflicts`}; open the Tailoring for details`;
}

export interface AutoscalerIndicatorProps {
  overview?: AutoscalerOverview;
  /** Conflicts known only by number, from the list endpoint. */
  conflictCount?: number;
  loading?: boolean;
  /** The Tailoring could not be loaded; the overview is a fallback from the list. */
  failed?: boolean;
}

/** Compact HPA / KEDA / VPA badges and a warning icon when autoscalers conflict. */
export function AutoscalerIndicator({ overview, conflictCount = 0, loading, failed }: AutoscalerIndicatorProps) {
  const kinds = overview?.kinds ?? [];
  const conflicts = overview?.conflicts ?? [];
  if (loading && kinds.length === 0) {
    return (
      <span className="text-sm text-subtle" aria-label="Loading autoscalers">
        …
      </span>
    );
  }
  const names = overview?.names ?? [];
  const title = failed
    ? 'Could not load the autoscalers of this Tailoring'
    : names.length > 0
      ? names.join(', ')
      : kinds.length === 0
        ? 'No autoscaler detected'
        : undefined;
  const conflictLabel =
    conflicts.length > 0
      ? `${conflicts.length === 1 ? 'Autoscaler conflict' : `${conflicts.length} autoscaler conflicts`}: ${conflicts.join('; ')}`
      : conflictCount > 0
        ? conflictCountLabel(conflictCount)
        : undefined;
  return (
    <div className="flex items-center gap-1 whitespace-nowrap" title={title}>
      {kinds.length === 0 && <span className="text-sm text-subtle">{failed ? '?' : '-'}</span>}
      <AutoscalerKindBadges kinds={kinds} />
      {conflictLabel && (
        <span
          role="img"
          tabIndex={0}
          aria-label={conflictLabel}
          title={conflicts.length > 0 ? conflicts.join('\n') : conflictLabel}
          className="inline-flex cursor-help text-warn"
        >
          <AlertTriangle className="w-4 h-4" />
        </span>
      )}
    </div>
  );
}

// Older servers' list entries carry no autoscaler fields, so those rows load
// their Tailoring; this keeps those requests from crowding out the rest.
const limitTailoringRequests = concurrencyLimiter(4);

function FetchedTailoringAutoscalers({ summary }: { summary: TailoringSummary }) {
  const query = useQuery({
    queryKey: ['tailoring', summary.namespace, summary.name],
    queryFn: () => limitTailoringRequests(() => apiClient.getTailoring(summary.namespace, summary.name)),
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
    retry: false,
  });
  if (query.data) return <AutoscalerIndicator overview={autoscalerOverview(query.data.status)} />;
  const fallback = autoscalerOverview({ vpaDetected: summary.vpaDetected === true });
  return <AutoscalerIndicator overview={fallback} loading={query.isLoading} failed={!!query.error} />;
}

/**
 * The autoscaler indicator of a Tailorings list row, from the list entry's
 * autoscalerKinds and autoscalerConflicts. Servers that predate those fields
 * get the Tailoring loaded per row instead.
 */
export function TailoringAutoscalers({ summary }: { summary: TailoringSummary }) {
  const listed = listAutoscalers(summary);
  if (!listed) return <FetchedTailoringAutoscalers summary={summary} />;
  return <AutoscalerIndicator overview={{ kinds: listed.kinds, names: [], conflicts: [] }} conflictCount={listed.conflicts} />;
}
