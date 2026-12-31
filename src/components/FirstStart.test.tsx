import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { FirstStart } from './FirstStart';
import { ServerContext, type ServerState } from '@/lib/server';

const renderWith = (server: Partial<ServerState>, props?: { hasAtelier?: boolean; gitConnected?: boolean }) =>
  renderToStaticMarkup(
    <MemoryRouter>
      <ServerContext.Provider value={{ clusters: [], showClusters: false, agentsUnavailable: false, ...server }}>
        <FirstStart {...props} />
      </ServerContext.Provider>
    </MemoryRouter>,
  );

describe('FirstStart', () => {
  test('shows simplified install steps for an admin with agents and policies', () => {
    const html = renderWith({
      info: {
        version: '0.5.0',
        cluster: 'prod-east',
        database: 'ready',
        missing: [],
        problems: [],
        caller: { role: 'admin', authenticated: true },
      },
    });
    expect(html).toContain('Getting started');
    expect(html).toContain('Open YAML generator');
    expect(html).toContain('Add a cluster');
    expect(html).toContain('New policy');
  });

  test('hides admin actions for a viewer and mentions metrics.url when Atelier is missing', () => {
    const html = renderWith(
      {
        info: {
          version: '0.5.0',
          cluster: 'prod-east',
          database: 'ready',
          missing: [],
          problems: [],
          caller: { role: 'viewer', authenticated: true },
        },
      },
      { hasAtelier: false },
    );
    expect(html).toContain('metrics.url');
    expect(html).not.toContain('Add a cluster');
    expect(html).not.toContain('New policy');
  });
});
