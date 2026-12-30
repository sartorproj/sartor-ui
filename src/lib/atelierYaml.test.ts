import { describe, expect, test } from 'bun:test';
import { atelierErrors, atelierYaml, EMPTY_ATELIER, type AtelierInput } from './atelierYaml';

const prometheus: AtelierInput = { ...EMPTY_ATELIER, prometheusUrl: 'http://prometheus:9090', gitSecret: 'github-token' };
const clickhouse: AtelierInput = { ...EMPTY_ATELIER, source: 'clickhouse', clickhouseUrl: 'http://clickhouse:8123', gitSecret: 'github-token' };

describe('atelierYaml', () => {
  test('Prometheus works without metricsSource, which older servers do not know', () => {
    expect(atelierYaml(prometheus)).toBe(`apiVersion: autoscaling.sartorproj.io/v1alpha1
kind: Atelier
metadata:
  name: default
spec:
  prometheus:
    url: http://prometheus:9090
  gitProvider:
    type: github
    secretRef:
      name: github-token
      namespace: sartor-system
`);
  });

  test('ClickHouse with every setting', () => {
    const yaml = atelierYaml({
      ...clickhouse,
      prometheusUrl: 'http://prometheus:9090',
      clickhouseSecret: 'clickhouse-auth',
      database: 'otel',
      preset: 'prometheus-names',
      clusterAttribute: 'k8s.cluster.name',
      gaugeTable: 'gauge',
      maxExecutionTime: '1m',
      skipVerify: true,
    });
    expect(yaml).toContain(`spec:
  metricsSource:
    type: clickhouse
    clickhouse:
      url: http://clickhouse:8123
      database: otel
      secretRef:
        name: clickhouse-auth
      insecureSkipVerify: true
      preset: prometheus-names
      clusterAttribute: k8s.cluster.name
      maxExecutionTime: 1m
      tables:
        gauge: gauge
  gitProvider:`);
    expect(yaml).not.toContain('  prometheus:');
  });

  test('the signoz preset has its own tables', () => {
    const tables = { gaugeTable: 'gauge', samplesTable: 'samples', timeSeriesTable: 'series' };
    const signoz = atelierYaml({ ...clickhouse, ...tables, preset: 'signoz' });
    expect(signoz).toContain(`      preset: signoz
      tables:
        samples: samples
        timeSeries: series
  gitProvider:`);
    expect(signoz).not.toContain('database');
    const otel = atelierYaml({ ...clickhouse, ...tables });
    expect(otel).toContain('gauge: gauge');
    expect(otel).not.toContain('samples');
    expect(atelierYaml({ ...clickhouse, preset: 'signoz', gaugeTable: 'a-b' })).toContain('preset: signoz');
    expect(atelierErrors({ ...clickhouse, preset: 'signoz', samplesTable: 'a-b' })).toHaveProperty('samplesTable');
  });

  test('a name of digits stays a string', () => {
    expect(atelierYaml({ ...prometheus, name: '123', gitSecret: '456' })).toContain('name: "456"');
  });

  test('asks for the required fields', () => {
    for (const input of [EMPTY_ATELIER, { ...prometheus, gitSecret: ' ' }, { ...clickhouse, clickhouseUrl: '' }]) {
      expect(atelierYaml(input)).toStartWith('# Please fill in');
    }
  });

  test('refuses what the server would refuse', () => {
    const cases: Array<Partial<AtelierInput>> = [
      { clickhouseUrl: 'clickhouse:8123' },
      { clickhouseUrl: 'http://user:pass@clickhouse:8123' },
      { database: 'a-b' },
      { sumTable: '1x' },
      { clusterAttribute: 'a b' },
      { maxExecutionTime: '30' },
      { name: 'a\nb' },
      { clickhouseSecret: 'x: y' },
    ];
    for (const patch of cases) {
      const input = { ...clickhouse, ...patch };
      expect(Object.keys(atelierErrors(input))).toEqual(Object.keys(patch));
      expect(atelierYaml(input)).toStartWith('# Please correct');
    }
  });

  test('settings of the other source are not checked', () => {
    expect(atelierErrors({ ...prometheus, clickhouseUrl: 'nope' })).toEqual({});
  });

  test('GitLab, with its address only when it is self-managed, and Flux read access', () => {
    const gitlab: AtelierInput = { ...prometheus, gitProvider: 'gitlab', gitSecret: 'gitlab-token' };
    expect(atelierYaml(gitlab)).toEndWith(`  gitProvider:
    type: gitlab
    secretRef:
      name: gitlab-token
      namespace: sartor-system
`);
    expect(atelierYaml({ ...gitlab, gitBaseUrl: ' https://git.example.com/gitlab ', fluxRead: true })).toEndWith(`  gitProvider:
    type: gitlab
    baseURL: https://git.example.com/gitlab
    secretRef:
      name: gitlab-token
      namespace: sartor-system
  flux:
    enabled: true
`);
  });

  test('checks the address of GitLab, but not when the provider is GitHub', () => {
    for (const gitBaseUrl of ['http://gitlab.example.com', 'gitlab.example.com', 'https://user:pass@gitlab.example.com', 'https://gitlab.example.com?a=b', 'https://gitlab.example.com#a', 'https://']) {
      expect(Object.keys(atelierErrors({ ...prometheus, gitProvider: 'gitlab', gitBaseUrl }))).toEqual(['gitBaseUrl']);
      expect(atelierYaml({ ...prometheus, gitBaseUrl })).toBe(atelierYaml(prometheus));
    }
    for (const gitBaseUrl of ['http://localhost:8080', 'http://127.0.0.1', 'http://[::1]:8080', 'https://gitlab.example.com:8443/']) {
      expect(atelierErrors({ ...prometheus, gitProvider: 'gitlab', gitBaseUrl })).toEqual({});
    }
  });
});
