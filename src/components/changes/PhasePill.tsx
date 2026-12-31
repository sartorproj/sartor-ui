import { changePhase } from '@/lib/changePhase';
import { Pill } from '../ops';

export function PhasePill({ phase }: { phase: string }) {
  const { label, tone, hint } = changePhase(phase);
  return (
    <Pill tone={tone} title={hint}>
      {label}
    </Pill>
  );
}
