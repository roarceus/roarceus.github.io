import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import UpdatesPage from './index.astro';

// The `_` prefix keeps this file out of Astro's routes.
// The layout reads the profile; vitest has no content collections, so both queries are stubbed.
vi.mock('@/lib/content/queries', () => ({
  getProfile: () =>
    Promise.resolve({
      data: {
        name: 'Test Person',
        title: 'Engineer',
        location: 'Boston',
        resume: 'resume.pdf',
        links: { github: 'https://github.com/test', linkedin: 'https://linkedin.com/in/test' },
      },
    }),
  getUpdates: () => Promise.resolve([]),
}));

type Component = Parameters<AstroContainer['renderToString']>[0];

let container: AstroContainer;

beforeAll(async () => {
  container = await AstroContainer.create();
});

describe('/updates/', () => {
  it('prints a muted No resources found line instead of an empty list', async () => {
    const html = await container.renderToString(UpdatesPage as Component);
    expect(html).toMatch(
      /<p class="[^"]*text-text-muted[^"]*">No resources found in default namespace\.<\/p>/,
    );
    expect(html).not.toContain('aria-label="All updates"');
    expect(html).toContain('RSS feed');
  });
});
