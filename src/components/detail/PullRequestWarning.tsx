import { TriangleAlert } from 'lucide-react';

/** What the server says about an open pull request with values that may be too low. */
export function PullRequestWarning({ text }: { text?: string }) {
  if (!text) return null;
  return (
    <div role="note" className="flex items-start gap-2 rounded-lg border border-warn/40 bg-warn/10 px-4 py-3 text-sm">
      <TriangleAlert aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-warn" />
      <div className="min-w-0 [overflow-wrap:anywhere]">
        <p className="font-semibold text-foreground">Check the open pull request before you merge it</p>
        <p className="mt-0.5 text-muted-foreground">{text}</p>
      </div>
    </div>
  );
}
