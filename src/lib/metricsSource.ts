import { asRecord, type AtelierSummary } from './api';

export interface MetricsSourceView {
  /** "Prometheus", "ClickHouse", or the type a newer server sent. */
  label: string;
  url?: string;
  connected: boolean;
  /** Why the last connection check failed; undefined when connected, before the first check and on older servers. */
  problem?: string;
  /** What the built-in ClickHouse queries read. */
  preset?: string;
}

const TYPE_LABELS: Record<string, string> = { prometheus: 'Prometheus', clickhouse: 'ClickHouse' };

export const PRESET_LABELS: Record<string, string> = {
  otel: 'OpenTelemetry metric names',
  'prometheus-names': 'Prometheus metric names',
  signoz: 'SigNoz tables',
};

const lookup = (labels: Record<string, string>, key: string) => (Object.hasOwn(labels, key) ? labels[key] : key);
const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : undefined);

/** The metrics backend in use; servers without metricsSource only know Prometheus. */
export function metricsSource(atelier: AtelierSummary): MetricsSourceView {
  const source = asRecord(atelier.metricsSource);
  const type = text(source.type);
  if (!type) return { label: TYPE_LABELS.prometheus, url: text(atelier.prometheusUrl), connected: atelier.prometheusConnected === true };
  const preset = text(source.preset);
  const connected = source.connected === true;
  return {
    label: lookup(TYPE_LABELS, type),
    url: text(source.url),
    connected,
    problem: connected ? undefined : text(source.message),
    preset: preset && lookup(PRESET_LABELS, preset),
  };
}
