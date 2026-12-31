// @ts-check
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { satteri } from '@astrojs/markdown-satteri';
import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'astro/config';

import { HOLD_SCRIPT } from './src/components/cluster/scene3d/hold.ts';
import { VIEW_TRANSITION_SCRIPT, VIEW_TRANSITION_STYLE } from './src/components/layout/view-transition.ts';
import { site as siteConfig } from './src/config/site.ts';
import { codeTheme, styleToClass } from './src/lib/markdown/code-highlight.ts';
import { externalLinkRel } from './src/lib/markdown/external-links.ts';
import { cspDirectives, hoistCspMeta, inlineHash } from './src/lib/seo/csp.ts';

/**
 * Moves Astro's CSP meta tag to right after <meta charset> in every built page (ADR 0004): a meta CSP
 * only applies to what follows it. The hashes cover script and style contents, so they still match.
 * @returns {import('astro').AstroIntegration}
 */
function hoistCsp() {
  return {
    name: 'hoist-csp',
    hooks: {
      'astro:build:done': async ({ dir }) => {
        const root = fileURLToPath(dir);
        const files = await readdir(root, { recursive: true });
        for (const file of files.filter((name) => name.endsWith('.html'))) {
          const path = `${root}/${file}`;
          await writeFile(path, hoistCspMeta(await readFile(path, 'utf8')));
        }
      },
    },
  };
}

// Production builds at "/", PR previews at "/pr-preview/pr-<N>/" (set by CI). See SPEC §2.
const base = process.env.BASE_PATH || '/';
const isProduction = base === '/';

export default defineConfig({
  site: siteConfig.url,
  base,
  output: 'static',
  // The CSP meta tag on every built page (ADR 0004): Astro adds script-src and style-src with a
  // SHA-256 hash of each inline script and style it emits, so islands load without 'unsafe-inline'.
  // Build only: the dev server injects its own inline code. Our own inline scripts, the hold on the 2D map
  // (#185) and the page transitions' quiet end in Firefox, and our own inline style, the page transition
  // opt-in (#207, ADR 0010), Astro doesn't hash, so their hashes are listed here.
  security: {
    csp: {
      directives: cspDirectives({
        contact: siteConfig.contact.endpoint,
        analytics: siteConfig.analytics.endpoint,
      }),
      scriptDirective: { hashes: [inlineHash(HOLD_SCRIPT), inlineHash(VIEW_TRANSITION_SCRIPT)] },
      styleDirective: { hashes: [inlineHash(VIEW_TRANSITION_STYLE)] },
    },
  },
  trailingSlash: 'always',
  integrations: [
    react(),
    hoistCsp(),
    // Production only (plan D6): previews are noindex and must never be listed. The thank-you page
    // is only reached after sending a message; Astro already leaves out the 404 page.
    ...(isProduction ? [sitemap({ filter: (page) => !page.includes('/contact/thanks/') })] : []),
  ],
  markdown: {
    // Highlighted code with classes instead of style attributes, which the CSP blocks (ADR 0004).
    shikiConfig: { theme: codeTheme, transformers: [styleToClass] },
    processor: satteri({
      // Site copy must read as human-written: no curly quotes or typographic dashes added at
      // build time (tests/static/content-style.test.ts checks the source, the e2e the output).
      features: { smartPunctuation: false },
      // Off-site links in Markdown open in a new tab with rel="noopener noreferrer", like ExternalLink.
      hastPlugins: [
        {
          name: 'external-links',
          element: {
            filter: ['a'],
            visit(node, ctx) {
              const rel = externalLinkRel(node.properties);
              if (!rel) return;
              ctx.setProperty(node, 'rel', rel);
              ctx.setProperty(node, 'target', '_blank');
            },
          },
        },
      ],
    }),
  },
  build: {
    // GitHub Pages branch deploys run Jekyll, which hides "_"-prefixed folders like Astro's
    // default "_astro". Use a plain name; public/.nojekyll is the second safeguard.
    assets: 'assets',
    // Keep CSS in files so the CSP can stay at style-src 'self'.
    inlineStylesheets: 'never',
  },
  vite: {
    plugins: [tailwindcss()],
    build: {
      // Never inline assets as data: URIs (Vite inlines files under 4 KB by default). A small
      // font subset got inlined and the CSP's font-src 'self' blocked it.
      assetsInlineLimit: 0,
      rolldownOptions: {
        output: {
          // React, react-dom and scheduler go in one shared chunk, so every island reuses it and the
          // budget check can tell island code from the runtime (stage-3 plan, Task 6c). Rolldown
          // replaces Rollup's manualChunks with codeSplitting groups.
          codeSplitting: {
            groups: [
              {
                name: 'react-runtime',
                test: /[\\/]node_modules[\\/](?:\.pnpm[\\/][^\\/]+[\\/]node_modules[\\/])?(?:react|react-dom|scheduler)[\\/]/,
              },
              // The state that the dashboard starts with, in one chunk with what it needs. The lazy chunks use bits of it,
              // each its own bits, and every one of them would cut it into more files, which compress worse (#362).
              // The bottle's is the scene's alone, and the config is on every page.
              { name: 'config', test: /[\\/]src[\\/]config[\\/]/, priority: 1 },
              { name: 'state', test: /[\\/]src[\\/]lib[\\/]state[\\/](?!bottle)/ },
            ],
          },
        },
      },
    },
  },
});
