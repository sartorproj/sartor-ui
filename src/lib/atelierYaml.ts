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
  gitProvider: string;
  gitSecret: string;
  gitSecretNamespace: string;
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
  gitSecret: '',
  gitSecretNamespace: 'sartor-system',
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
const OBJECT_NAME = /^[a-z0-9]([a-z0-9.-]{0,251}[a-z0-9])?$/;
const DURATION = /^(\d+(\.\d+)?(ms|s|m|h))+$/;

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

/** Problems with the values that are filled in; empty required fields are reported by missingFields. */
export function atelierErrors(input: AtelierInput): AtelierErrors {
  const errors: AtelierErrors = {};
  const check = (key: keyof AtelierInput, test: (value: string) => string | undefined) => {
    const value = String(input[key]).trim();
    const error = value ? test(value) : undefined;
    if (error) errors[key] = error;
  };
  const matches = (pattern: RegExp, message: string) => (value: string) => (pattern.test(value) ? undefined : message);
  const objectName = matches(OBJECT_NAME, 'Lowercase letters, digits, dots and dashes only');
  const identifier = matches(IDENTIFIER, 'Letters, digits and underscores only');
  check('name', objectName);
  check('gitSecret', objectName);
  check('gitSecretNamespace', objectName);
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
  const lines = ['apiVersion: autoscaling.sartorproj.io/v1alpha1', 'kind: Atelier', 'metadata:', `  name: ${input.name}`, 'spec:'];
  const add = (indent: number, key: string, value: string | boolean | undefined) => {
    if (value !== undefined && value !== '' && value !== false) lines.push(`${' '.repeat(indent)}${key}: ${value}`);
  };
  const open = (indent: number, key: string) => lines.push(`${' '.repeat(indent)}${key}:`);
  const secret = (indent: number, name: string, namespace?: string) => {
    if (!name) return;
    open(indent, 'secretRef');
    add(indent + 2, 'name', name);
    add(indent + 2, 'namespace', namespace);
  };
  const quoted = (value: string) => (value ? JSON.stringify(value) : undefined);

  if (input.source === 'prometheus') {
    open(2, 'prometheus');
    add(4, 'url', quoted(input.prometheusUrl));
    secret(4, input.prometheusSecret, input.prometheusSecretNamespace);
    add(4, 'insecureSkipVerify', input.skipVerify);
    add(4, 'clusterLabel', quoted(input.clusterLabel));
  } else {
    open(2, 'metricsSource');
    add(4, 'type', 'clickhouse');
    open(4, 'clickhouse');
    add(6, 'url', quoted(input.clickhouseUrl));
    add(6, 'database', quoted(input.database));
    secret(6, input.clickhouseSecret);
    add(6, 'insecureSkipVerify', input.skipVerify);
    add(6, 'preset', input.preset);
    add(6, 'clusterAttribute', quoted(input.clusterAttribute));
    add(6, 'maxExecutionTime', input.maxExecutionTime);
    const tables = presetTables(input.preset);
    if (tables.some(([, field]) => input[field])) {
      open(6, 'tables');
      for (const [key, field] of tables) add(8, key, quoted(input[field]));
    }
  }
  open(2, 'gitProvider');
  add(4, 'type', input.gitProvider);
  secret(4, input.gitSecret, input.gitSecretNamespace);
  return `${lines.join('\n')}\n`;
}
