import { settingValue } from './sizing';
import type { Schemas } from './v2/client';

type Source = Schemas['SettingSource'];
type Block = Schemas['EffectiveSettings']['writes']['blockedBy'][number];

const SOURCES: Record<string, string> = {
  tailoring: 'Tailoring',
  fitProfile: 'Fit Profile',
  override: 'Override',
  policy: 'Policy',
  atelier: 'Atelier',
  namespace: 'Namespace',
  default: 'Built-in default',
  workload: 'Annotation of the workload',
};

export function sourceText({ type, name, preset }: Source): string {
  const label = Object.hasOwn(SOURCES, type) ? SOURCES[type] : type;
  const named = name && type !== 'override' && type !== 'default' ? `${label} ${name}` : label;
  return preset ? `${named} (preset ${preset})` : named;
}

/** Why there is no pull request, and what helps, in plain words. */
export function blockText({ code, source }: Block, hasTailoring: boolean): { why: string; help?: string } {
  const policy = source?.type === 'policy' && source.name ? `The policy ${source.name}` : 'A policy';
  switch (code) {
    case 'optedOut':
      return { why: 'An annotation turns Sartor off for this workload or its namespace.', help: 'Remove the annotation, such as sartor.sartorproj.io/write-back, to turn it on again.' };
    case 'paused':
      return source?.type === 'override'
        ? { why: 'The override of this workload pauses it.', help: 'Change the override below to go on.' }
        : { why: 'The Tailoring of this workload is paused.', help: 'Set spec.paused of the Tailoring to false to go on.' };
    case 'recommendOnly':
      return { why: `${policy} only allows recommendations.`, help: 'A policy with a higher priority can allow pull requests.' };
    case 'guardrailConflict':
      return { why: 'The guardrails contradict each other: no value fits all of them.', help: 'Change one of the policies below.' };
    case 'noFile':
      return {
        why: "Sartor doesn't know which file in Git has the resources of this workload.",
        help: hasTailoring ? 'Set spec.writeBack of the Tailoring.' : 'Name the file in the override of this workload.',
      };
    case 'writesDisabled':
      return { why: "This server doesn't write to Git, for any workload." };
    case 'ignored':
      return { why: 'The last pull request was closed with the label sartor-ignore.', help: 'Remove the label from it to get pull requests again.' };
    case 'controllerRunning':
      return {
        why: 'A controller in the cluster still analyzes this workload. It knows neither policies nor overrides, so they have no effect yet.',
        help: 'They count once the agent has replaced the controller.',
      };
    case 'clusterUnavailable':
      return { why: "The server can't reach the cluster of this workload at the moment.", help: 'It goes on by itself when the agent is back.' };
    case 'noTailoring':
      return {
        why: 'Sartor doesn\'t analyze this workload: it has no Tailoring, and no policy applies to it.',
        help: 'Create a policy or a Tailoring for it to get pull requests.',
      };
    default:
      return { why: '' };
  }
}

/** The reasons in the order to read them. When the workload isn't analyzed, solving another one changes nothing. */
export function blocksOf(blocks: Block[], hasTailoring: boolean): (Block & { why: string; help?: string })[] {
  const analyzed = isAnalyzed(blocks);
  const all = blocks.map((block) => {
    const { why, help } = blockText(block, hasTailoring);
    return { ...block, why, help: analyzed || block.code === 'noTailoring' ? help : undefined };
  });
  return [...all.filter((b) => b.code === 'noTailoring'), ...all.filter((b) => b.code !== 'noTailoring')];
}

/** Whether a policy selects a workload that the server hasn't added to those it analyzes yet, if it isn't known there. */
export const isComing = ({ tailoring, policies, writes }: Schemas['EffectiveSettings']) =>
  !tailoring && policies.length > 0 && !writes.blockedBy.some(({ code }) => ['noTailoring', 'controllerRunning', 'clusterUnavailable'].includes(code));

export const isAnalyzed = (blocks: Block[]) => !blocks.some((b) => b.code === 'noTailoring');

/** When the next pull request comes, if nothing stops it. */
export function nextText({ settings, guardrails }: Pick<Schemas['EffectiveSettings'], 'settings' | 'guardrails'>): string {
  const value = (name: string) => {
    const found = [...settings, ...guardrails].find((s) => s.name === name);
    return found && settingValue(name, found.value);
  };
  const [change, cooldown, limit] = [value('minChangePercent'), value('cooldownPeriod'), value('maxChangePercent')];
  return [
    change ? `There is one when a recommendation differs by at least ${change} from the values now` : 'There is one when a recommendation differs enough from the values now',
    cooldown ? `, and not sooner than ${cooldown} after the last one.` : '.',
    limit ? ` Each moves a value by at most ${limit}, so a bigger change takes several.` : '',
  ].join('');
}
