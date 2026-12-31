import { Pill } from '@/components/ops';
import { destinationText } from '@/lib/alertRoutes';
import { messageView } from '@/lib/alerts';
import type { Schemas } from '@/lib/v2/client';

/** What became of the test messages of a route. */
export function TestResult({ messages }: { messages: Schemas['Message'][] }) {
  if (messages.length === 0) return <p>The route has no destinations, so no message was sent.</p>;
  return (
    <ul className="grid gap-1.5">
      {messages.map((m) => {
        const view = messageView(m.state);
        return (
          <li key={m.id} className="[overflow-wrap:anywhere]">
            <span className="flex flex-wrap items-center gap-2">
              {destinationText({ integration: m.integration, channel: m.destination })} <Pill tone={view.tone}>{view.label}</Pill>
            </span>
            {m.error && <p className="text-13 text-bad">{m.error}</p>}
          </li>
        );
      })}
    </ul>
  );
}
