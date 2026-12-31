import { expect, test } from 'bun:test';
import { helmCommand, joinOf } from './agentInstall';
import { agent } from './v2/testFixtures';

const registration = { servers: ['grpcs://sartor.example.com:8443', 'wss://sartor.example.com'], token: 'secret-token', caHash: 'sha256:abc' };

test('the command for Helm has the values that the chart knows', () => {
  const command = helmCommand(registration, 'auto');
  for (const part of ['--set mode=agent', "--set 'agent.server.addresses={grpcs://sartor.example.com:8443,wss://sartor.example.com}'", '--set agent.server.caHash=sha256:abc', '--set agent.token=secret-token', '--set metrics.url=']) expect(command).toContain(part);
  expect(helmCommand(registration, 'central')).not.toContain('metrics.url');
  expect(helmCommand({ ...registration, servers: [] }, 'auto')).toContain('SERVER_ADDRESS');
});

test('an agent has used its token only when the token is gone and it connected again', () => {
  const at = '2026-01-05T12:00:00Z';
  expect(joinOf(undefined)).toBe('waiting');
  expect(joinOf(agent('waiting', { tokenExpiresAt: at }))).toBe('waiting');
  expect(joinOf(agent('connected', { connectedAt: at }), at)).toBe('waiting');
  expect(joinOf(agent('connected', { connectedAt: at, tokenExpiresAt: at }))).toBe('waiting');
  expect(joinOf(agent('tooOld'))).toBe('refused');
  const metrics = { source: 'central' as const, configured: 'auto', label: 'x' };
  expect(joinOf(agent('connected', { connectedAt: at, metrics }))).toBe('connected');
  expect(joinOf(agent('connected', { connectedAt: at, metrics: { ...metrics, checkedAt: at } }))).toBe('ready');
  expect(joinOf(agent('connected', { connectedAt: at, metrics: { ...metrics, checkedAt: at, error: 'x' } }))).toBe('noMetrics');
});
