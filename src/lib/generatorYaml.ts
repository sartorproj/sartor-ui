import { DURATION } from './atelierYaml';
import { DEFAULT_MIN_CONFIDENCE } from './profileRecommendation';
import { toYaml, type YamlValue } from './yaml';

const MISSING = '# Please fill in all required fields (marked with *)';

export interface FitProfileInput {
  name: string;
  namespace: string;
  strategy: string;
  displayName: string;
  description: string;
  /** JSON */
  parameters: string;
}

/** The FitProfile as YAML, or a comment that says what is missing. */
export function fitProfileYaml(input: FitProfileInput): string {
  const [name, namespace] = [input.name.trim(), input.namespace.trim()];
  if (!name || !namespace || !input.strategy) return MISSING;
  let parameters: { [key: string]: YamlValue };
  try {
    parameters = JSON.parse(input.parameters || '{}');
  } catch {
    return '# Invalid JSON in parameters field. Please check your JSON syntax.';
  }
  return toYaml({
    apiVersion: 'autoscaling.sartorproj.io/v1alpha1',
    kind: 'FitProfile',
    metadata: { name, namespace },
    spec: {
      strategy: input.strategy,
      displayName: input.displayName.trim() || undefined,
      description: input.description.trim() || undefined,
      parameters,
    },
  });
}

export interface TailoringInput {
  name: string;
  namespace: string;
  targetKind: string;
  targetName: string;
  fitProfileName: string;
  fitProfileNamespace: string;
  profileMode: string;
  minConfidence: string;
  repository: string;
  filePath: string;
  writeBackType: string;
  helmValuePath: string;
  analysisWindow: string;
  paused: boolean;
}

export type TailoringErrors = Partial<Record<'minConfidence' | 'analysisWindow', string>>;

/** Values the CRD refuses, or accepts although Sartor cannot read them. */
export function tailoringErrors(input: Pick<TailoringInput, 'profileMode' | 'minConfidence' | 'analysisWindow'>): TailoringErrors {
  const errors: TailoringErrors = {};
  const confidence = input.minConfidence.trim();
  if (input.profileMode === 'auto' && confidence && !(/^\d+$/.test(confidence) && Number(confidence) <= 100)) {
    errors.minConfidence = 'A whole number from 0 to 100';
  }
  // The CRD takes any string, but one that is not a Go duration, such as 7d, breaks the server's list of Tailorings.
  const window = input.analysisWindow.trim();
  if (window && !(DURATION.test(window) && /[1-9]/.test(window))) {
    errors.analysisWindow = 'A duration in hours, minutes or seconds, such as 168h for 7 days';
  }
  return errors;
}

/** The Tailoring as YAML, or a comment that says what is missing. */
export function tailoringYaml(raw: TailoringInput): string {
  const input = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v])) as unknown as TailoringInput;
  if ([input.name, input.namespace, input.targetName, input.fitProfileName, input.repository, input.filePath].some((v) => !v)) return MISSING;
  if (Object.keys(tailoringErrors(input)).length > 0) return '# Please correct the fields marked in red';

  // recommend is the default, and older servers do not know the field.
  const auto = input.profileMode === 'auto';
  const minConfidence = input.minConfidence === '' ? DEFAULT_MIN_CONFIDENCE : Number(input.minConfidence);
  return toYaml({
    apiVersion: 'autoscaling.sartorproj.io/v1alpha1',
    kind: 'Tailoring',
    metadata: { name: input.name, namespace: input.namespace },
    spec: {
      target: { kind: input.targetKind, name: input.targetName },
      fitProfileRef: {
        name: input.fitProfileName,
        namespace: input.fitProfileNamespace && input.fitProfileNamespace !== input.namespace ? input.fitProfileNamespace : undefined,
      },
      fitProfileMode: auto ? 'auto' : undefined,
      fitProfileMinConfidence: auto && minConfidence !== DEFAULT_MIN_CONFIDENCE ? minConfidence : undefined,
      writeBack: {
        repository: input.repository,
        path: input.filePath,
        type: input.writeBackType,
        helmValuePath: (input.writeBackType === 'helm' && input.helmValuePath) || undefined,
      },
      analysisWindow: input.analysisWindow || undefined,
      paused: input.paused,
    },
  });
}
