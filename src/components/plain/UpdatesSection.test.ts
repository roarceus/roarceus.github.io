import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import UpdatesSection from './UpdatesSection.astro';

vi.mock('@/lib/content/queries', () => ({ getUpdates: () => Promise.resolve([]) }));

type Component = Parameters<AstroContainer['renderToString']>[0];

let container: AstroContainer;

beforeAll(async () => {
  container = await AstroContainer.create();
});

describe('UpdatesSection', () => {
  it('prints a muted No resources found line instead of an empty list', async () => {
    const html = await container.renderToString(UpdatesSection as Component);
    expect(html).toMatch(
      /<p class="[^"]*text-text-muted[^"]*">No resources found in default namespace\.<\/p>/,
    );
    expect(html).not.toContain('<ol');
    expect(html).toContain('All updates');
  });
});
