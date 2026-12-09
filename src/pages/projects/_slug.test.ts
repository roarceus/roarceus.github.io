import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import Empty from '@/components/ui/Panel.astro';

import ProjectPage from './[slug].astro';

// The `_` prefix keeps this file out of Astro's routes. Vitest has no content collections, so the
// queries the page and its layout read are stubbed; any small component stands in for the body.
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
  getNodeLabel: () => Promise.resolve(undefined),
  getProjects: () => Promise.resolve([]),
  renderEntry: () => Promise.resolve({ Content: Empty as unknown }),
}));

type Component = Parameters<AstroContainer['renderToString']>[0];

let container: AstroContainer;

beforeAll(async () => {
  container = await AstroContainer.create();
});

const project = (links: { repo?: string; demo?: string }) => ({
  id: 'demo-project',
  data: { name: 'Demo project', tagline: 'A small test project.', status: 'completed', tech: ['Go'], links },
});

const render = (links: { repo?: string; demo?: string }) =>
  container.renderToString(ProjectPage as Component, {
    params: { slug: 'demo-project' },
    props: { project: project(links) },
  });

describe('/projects/<slug>/', () => {
  it('leaves out the links row for a project with no repo or demo', async () => {
    const html = await render({});
    expect(html).not.toContain('Source<span');
    expect(html).not.toContain('Demo<span');
    expect(html).not.toContain('gap-x-5 font-mono text-sm');
  });

  it('shows the links row when the project has a repo', async () => {
    const html = await render({ repo: 'https://github.com/test/demo' });
    expect(html).toContain('gap-x-5 font-mono text-sm');
    expect(html).toContain('Source<span');
  });
});
