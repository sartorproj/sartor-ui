import { toYaml } from './yaml';

export interface AtelierInput {
  name: string;
  source: 'prometheus' | 'clickhouse';
  prometheusUrl: string;
  prometheusSecret: string;
  prometheusSecretNamespace: string;
  clusterLabel: string;
  clickhouseUrl: string;
  clickhouseSecret: string;
  database: string;
  preset: 'otel' | 'prometheus-names' | 'signoz';
  clusterAttribute: string;
  gaugeTable: string;
  sumTable: string;
  /** The signoz preset reads these two instead of gauge and sum. */
  samplesTable: string;
  timeSeriesTable: string;
  maxExecutionTime: string;
  skipVerify: boolean;
  gitProvider: 'github' | 'gitlab';
  /** Only for a self-managed GitLab. */
  gitBaseUrl: string;
  gitSecret: string;
  gitSecretNamespace: string;
  fluxRead: boolean;
}

export const EMPTY_ATELIER: AtelierInput = {
  name: 'default',
  source: 'prometheus',
  prometheusUrl: '',
  prometheusSecret: '',
  prometheusSecretNamespace: 'sartor-system',
  clusterLabel: '',
  clickhouseUrl: '',
  clickhouseSecret: '',
  database: '',
  preset: 'otel',
  clusterAttribute: '',
  gaugeTable: '',
  sumTable: '',
  samplesTable: '',
  timeSeriesTable: '',
  maxExecutionTime: '',
  skipVerify: false,
  gitProvider: 'github',
  gitBaseUrl: '',
  gitSecret: '',
  gitSecretNamespace: 'sartor-system',
  fluxRead: false,
};

/** The tables the preset reads, by their key in the Atelier; the others are left out of the YAML. */
export function presetTables(preset: AtelierInput['preset']) {
  return preset === 'signoz'
    ? ([['samples', 'samplesTable'], ['timeSeries', 'timeSeriesTable']] as const)
    : ([['gauge', 'gaugeTable'], ['sum', 'sumTable']] as const);
}

export type AtelierErrors = Partial<Record<keyof AtelierInput, string>>;

// The patterns of the Atelier CRD.
const IDENTIFIER = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
const ATTRIBUTE = /^[a-zA-Z_][a-zA-Z0-9_./-]*$/;
export const OBJECT_NAME = /^[a-z0-9]([a-z0-9.-]{0,251}[a-z0-9])?$/;
export const OBJECT_NAME_HINT = 'Lowercase letters, digits, dots and dashes only';
export const DURATION = /^(\d+(\.\d+)?(ms|s|m|h))+$/;

function urlError(value: string): string | undefined {
  if (!/^https?:\/\//.test(value)) return 'Must start with http:// or https://';
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return 'Not a valid URL';
  }
  if (url.username || url.password) return 'Must not contain credentials: put them in a Secret';
  return undefined;
}

// Sartor refuses these when it connects.
function gitlabUrlError(value: string): string | undefined {
  const error = urlError(value);
  if (error) return error;
  const { protocol, hostname, search, hash } = new URL(value);
  if (search || hash) return 'Only the address, without ? or #';
  const local = hostname === 'localhost' || hostname === '[::1]' || hostname.startsWith('127.');
  return protocol === 'https:' || local ? undefined : 'Must start with https://, because the token is sent to it';
}

/** Problems with the values that are filled in; empty required fields are reported by missingFields. */
export function atelierErrors(input: AtelierInput): AtelierErrors {
  const errors: AtelierErrors = {};
  const check = (key: keyof AtelierInput, test: (value: string) => string | undefined) => {
    const value = String(input[key]).trim();
    const error = value ? test(value) : undefined;
    if (error) errors[key] = error;
  };
  const matches = (pattern: RegExp, message: string) => (value: string) => (pattern.test(value) ? undefined : message);
  const objectName = matches(OBJECT_NAME, OBJECT_NAME_HINT);
  const identifier = matches(IDENTIFIER, 'Letters, digits and underscores only');
  check('name', objectName);
  check('gitSecret', objectName);
  check('gitSecretNamespace', objectName);
  if (input.gitProvider === 'gitlab') check('gitBaseUrl', gitlabUrlError);
  if (input.source === 'prometheus') {
    check('prometheusUrl', urlError);
    check('prometheusSecret', objectName);
    check('prometheusSecretNamespace', objectName);
    check('clusterLabel', identifier);
  } else {
    check('clickhouseUrl', urlError);
    check('clickhouseSecret', objectName);
    check('database', identifier);
    for (const [, field] of presetTables(input.preset)) check(field, identifier);
    check('clusterAttribute', matches(ATTRIBUTE, 'Letters, digits and _ . / - only'));
    check('maxExecutionTime', matches(DURATION, 'A duration such as 30s or 1m'));
  }
  return errors;
}

export function missingFields(input: AtelierInput): boolean {
  const url = input.source === 'prometheus' ? input.prometheusUrl : input.clickhouseUrl;
  return [input.name, url, input.gitSecret].some((v) => !v.trim());
}

/** The Atelier as YAML, or a comment that says what is missing. */
export function atelierYaml(raw: AtelierInput): string {
  if (missingFields(raw)) return '# Please fill in all required fields (marked with *)';
  if (Object.keys(atelierErrors(raw)).length > 0) return '# Please correct the fields marked in red';
  const input = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v])) as unknown as AtelierInput;
  const optional = (value: string | boolean) => value || undefined;
  const secretRef = (name: string, namespace?: string) => (name ? { name, namespace: namespace || undefined } : undefined);
  const tables = presetTables(input.preset).filter(([, field]) => input[field]);
  const source =
    input.source === 'prometheus'
      ? {
          prometheus: {
            url: input.prometheusUrl,
            secretRef: secretRef(input.prometheusSecret, input.prometheusSecretNamespace),
            insecureSkipVerify: optional(input.skipVerify),
            clusterLabel: optional(input.clusterLabel),
          },
        }
      : {
          metricsSource: {
            type: 'clickhouse',
            clickhouse: {
              url: input.clickhouseUrl,
              database: optional(input.database),
              secretRef: secretRef(input.clickhouseSecret),
              insecureSkipVerify: optional(input.skipVerify),
              preset: input.preset,
              clusterAttribute: optional(input.clusterAttribute),
              maxExecutionTime: optional(input.maxExecutionTime),
              tables: tables.length > 0 ? Object.fromEntries(tables.map(([key, field]) => [key, input[field]])) : undefined,
            },
          },
        };
  return toYaml({
    apiVersion: 'autoscaling.sartorproj.io/v1alpha1',
    kind: 'Atelier',
    metadata: { name: input.name },
    spec: {
      ...source,
      gitProvider: {
        type: input.gitProvider,
        baseURL: input.gitProvider === 'gitlab' ? optional(input.gitBaseUrl) : undefined,
        secretRef: secretRef(input.gitSecret, input.gitSecretNamespace),
      },
      flux: input.fluxRead ? { enabled: true } : undefined,
    },
  });
}
