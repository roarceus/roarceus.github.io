import { describe, expect, it } from 'vitest';

import {
  checkBudgets,
  collectGraph,
  dynamicImports,
  islandEntries,
  lazyGraph,
  startupScripts,
  staticImports,
} from './budgets';

const PAGE = `<!doctype html><html><head>
<script type="application/ld+json">{"@type":"Person"}</script>
<link rel="modulepreload" href="/assets/pre.js">
<script>console.log("inline")</script>
<script type="module" src="/assets/page.js"></script>
</head><body>
<astro-island uid="a" component-url="/assets/Terminal.js" renderer-url="/assets/client.js" props="{}"></astro-island>
</body></html>`;

describe('startupScripts', () => {
  it('lists every script the page loads at startup, and its inline scripts', () => {
    const { entries, inline } = startupScripts(PAGE);
    expect(entries).toEqual([
      '/assets/pre.js',
      '/assets/page.js',
      '/assets/Terminal.js',
      '/assets/client.js',
    ]);
    expect(inline).toEqual(['console.log("inline")']);
  });

  it('matches tags in any case and end tags the way browsers read them', () => {
    const html = `<SCRIPT TYPE="module" SRC="/assets/a.js"></SCRIPT ><Script>run()</Script >
<LINK REL="modulepreload" HREF="/assets/b.js"><ASTRO-ISLAND COMPONENT-URL="/assets/c.js"></ASTRO-ISLAND>
<script>two()</script\t\n bar>`;
    expect(startupScripts(html)).toEqual({
      entries: ['/assets/a.js', '/assets/b.js', '/assets/c.js'],
      inline: ['run()', 'two()'],
    });
  });

  it('skips JSON-LD and does not count a URL twice', () => {
    const html = `${PAGE}<astro-island component-url="/assets/Terminal.js" renderer-url="/assets/client.js"></astro-island>`;
    expect(startupScripts(html).entries).toHaveLength(4);
  });
});

describe('islandEntries', () => {
  it('lists island component and renderer URLs only', () => {
    expect(islandEntries(PAGE)).toEqual(['/assets/Terminal.js', '/assets/client.js']);
  });
});

describe('staticImports', () => {
  it('finds static imports and re-exports in minified code, never dynamic import()', () => {
    const code = `import{a as b}from"./react.js";import"./side.js";export*from"./all.js";export{c}from'./c.js';const l=()=>import("./lazy.js");`;
    expect(staticImports(code)).toEqual(['./react.js', './side.js', './all.js', './c.js']);
  });
});

describe('collectGraph', () => {
  const files: Record<string, string> = {
    '/assets/Terminal.js':
      'import{x}from"./react-runtime.A.js";import"./yaml.js";const y=()=>import("./lazy.js")',
    '/assets/client.js': 'import{x}from"./react-runtime.A.js"',
    '/assets/react-runtime.A.js': '',
    '/assets/yaml.js': 'import"./react-runtime.A.js"',
  };

  it('walks static imports once each and leaves lazy chunks out', () => {
    const graph = collectGraph(['/assets/Terminal.js', '/assets/client.js'], (url) => files[url] ?? '');
    expect(graph).toEqual([
      '/assets/Terminal.js',
      '/assets/client.js',
      '/assets/react-runtime.A.js',
      '/assets/yaml.js',
    ]);
  });

  it('resolves relative imports from the importing file', () => {
    const graph = collectGraph(['/pr-preview/pr-9/assets/a.js'], (url) =>
      url.endsWith('a.js') ? 'import"../b.js"' : '',
    );
    expect(graph).toEqual(['/pr-preview/pr-9/assets/a.js', '/pr-preview/pr-9/b.js']);
  });
});

describe('dynamicImports', () => {
  it('reads the template literals the minifier writes', () => {
    expect(dynamicImports('R=()=>t(()=>import(`./Scene3D.Cm.js`),__vite__mapDeps([0,1]))')).toEqual([
      './Scene3D.Cm.js',
    ]);
  });

  it('finds only dynamic import() specifiers', () => {
    const code = `import{a}from"./a.js";const s=()=>import("./Scene3D.B.js"),c=()=>import('./c.js');`;
    expect(dynamicImports(code)).toEqual(['./Scene3D.B.js', './c.js']);
  });
});

// The 3D scene is a lazy chunk with its own budget (stage-4 Task 6): what it loads beyond startup.
describe('lazyGraph', () => {
  const files: Record<string, string> = {
    '/assets/Terminal.js':
      'import"./react-runtime.A.js";const s=()=>import("./Scene3D.B.js"),c=()=>import("./Contact.C.js")',
    '/assets/react-runtime.A.js': '',
    '/assets/Scene3D.B.js': 'import"./three.D.js";import"./react-runtime.A.js"',
    '/assets/three.D.js': '',
    '/assets/Contact.C.js': '',
  };

  it('collects the matching lazy chunk and its imports, minus what startup already loads', () => {
    const startup = ['/assets/Terminal.js', '/assets/react-runtime.A.js'];
    expect(lazyGraph(startup, /\/Scene3D\./, (url) => files[url] ?? '')).toEqual([
      '/assets/Scene3D.B.js',
      '/assets/three.D.js',
    ]);
  });

  it('is empty when nothing imports a matching chunk', () => {
    expect(lazyGraph(['/assets/react-runtime.A.js'], /\/Scene3D\./, (url) => files[url] ?? '')).toEqual([]);
  });
});

describe('checkBudgets', () => {
  const budgets = {
    islandBytes: 61440,
    startupBytes: 80000,
    sceneBytes: 158720,
    roomBytes: 1160,
    helmBytes: 3000,
    arrivalBytes: 3200,
    bayBytes: 7000,
    animalBytes: 7000,
    airBytes: 7000,
    landmarkBytes: 7000,
    boothBytes: 7000,
    boothCardBytes: 7000,
    signalBytes: 7000,
    bottleBytes: 7000,
    introBytes: 7000,
    soundBytes: 7000,
    suggestBytes: 7000,
    gameBytes: 880,
    pages: { 'index.html': 1000, 'plain/index.html': 500 },
  };

  it('passes when everything is at or under its limit', () => {
    const measured = {
      islandBytes: 61440,
      startupBytes: 79999,
      sceneBytes: 158720,
      roomBytes: 1160,
      helmBytes: 3000,
      arrivalBytes: 3200,
      bayBytes: 7000,
      animalBytes: 7000,
      airBytes: 7000,
      landmarkBytes: 7000,
      boothBytes: 7000,
      boothCardBytes: 7000,
      signalBytes: 7000,
      bottleBytes: 7000,
      introBytes: 7000,
      soundBytes: 7000,
      suggestBytes: 7000,
      gameBytes: 880,
      pages: { 'index.html': 1000, 'plain/index.html': 0 },
    };
    expect(checkBudgets(measured, budgets)).toEqual([]);
  });

  it('names each limit that is exceeded, with both numbers', () => {
    const measured = {
      islandBytes: 61441,
      startupBytes: 80001,
      sceneBytes: 158721,
      roomBytes: 1161,
      helmBytes: 3001,
      arrivalBytes: 3201,
      bayBytes: 7001,
      animalBytes: 7001,
      airBytes: 7001,
      landmarkBytes: 7001,
      boothBytes: 7001,
      boothCardBytes: 7001,
      signalBytes: 7001,
      bottleBytes: 7001,
      introBytes: 7001,
      soundBytes: 7001,
      suggestBytes: 7001,
      gameBytes: 881,
      pages: { 'index.html': 1200, 'plain/index.html': 500 },
    };
    expect(checkBudgets(measured, budgets)).toEqual([
      'island code is 61441 bytes gzipped, over the 61440 budget',
      'dashboard startup is 80001 bytes gzipped, over the 80000 budget',
      '3D scene chunk is 158721 bytes gzipped, over the 158720 budget',
      '3D room chunk is 1161 bytes gzipped, over the 1160 budget',
      'helm chunk is 3001 bytes gzipped, over the 3000 budget',
      'arrival chunk is 3201 bytes gzipped, over the 3200 budget',
      'bay chunk is 7001 bytes gzipped, over the 7000 budget',
      'animals chunk is 7001 bytes gzipped, over the 7000 budget',
      'clouds chunk is 7001 bytes gzipped, over the 7000 budget',
      'landmarks chunk is 7001 bytes gzipped, over the 7000 budget',
      'booth chunk is 7001 bytes gzipped, over the 7000 budget',
      'booth card chunk is 7001 bytes gzipped, over the 7000 budget',
      'signal chunk is 7001 bytes gzipped, over the 7000 budget',
      'bottle chunk is 7001 bytes gzipped, over the 7000 budget',
      'arrival card and turn chunks are 7001 bytes gzipped, over the 7000 budget',
      'sound chunk is 7001 bytes gzipped, over the 7000 budget',
      'suggestions chunk is 7001 bytes gzipped, over the 7000 budget',
      'game chunk is 881 bytes gzipped, over the 880 budget',
      'index.html scripts are 1200 bytes gzipped, over the 1000 budget',
    ]);
  });

  it('fails when a lazy chunk is missing from the build', () => {
    const measured = {
      islandBytes: 0,
      startupBytes: 0,
      sceneBytes: 0,
      roomBytes: 0,
      helmBytes: 0,
      arrivalBytes: 0,
      bayBytes: 0,
      animalBytes: 0,
      airBytes: 0,
      landmarkBytes: 0,
      boothBytes: 0,
      boothCardBytes: 0,
      signalBytes: 0,
      bottleBytes: 0,
      introBytes: 0,
      soundBytes: 0,
      suggestBytes: 0,
      gameBytes: 0,
      pages: { 'index.html': 0, 'plain/index.html': 0 },
    };
    expect(checkBudgets(measured, budgets)).toEqual([
      'the 3D scene chunk was not found in the dashboard build',
      'the 3D room chunk was not found in the dashboard build',
      'the helm chunk was not found in the dashboard build',
      'the arrival chunk was not found in the dashboard build',
      'the bay chunk was not found in the dashboard build',
      'the animals chunk was not found in the dashboard build',
      'the clouds chunk was not found in the dashboard build',
      'the landmarks chunk was not found in the dashboard build',
      'the booth chunk was not found in the dashboard build',
      'the booth card chunk was not found in the dashboard build',
      'the signal chunk was not found in the dashboard build',
      'the bottle chunk was not found in the dashboard build',
      'the arrival card and turn chunks were not found in the dashboard build',
      'the sound chunk was not found in the dashboard build',
      'the suggestions chunk was not found in the dashboard build',
      'the game chunk was not found in the dashboard build',
    ]);
  });

  it('fails a page that has no recorded budget', () => {
    const measured = {
      islandBytes: 0,
      startupBytes: 0,
      sceneBytes: 1,
      roomBytes: 1,
      helmBytes: 1,
      arrivalBytes: 1,
      bayBytes: 1,
      animalBytes: 1,
      airBytes: 1,
      landmarkBytes: 1,
      boothBytes: 1,
      boothCardBytes: 1,
      signalBytes: 1,
      bottleBytes: 1,
      introBytes: 1,
      soundBytes: 1,
      suggestBytes: 1,
      gameBytes: 1,
      pages: { 'index.html': 0, 'plain/index.html': 0, 'new.html': 5 },
    };
    expect(checkBudgets(measured, budgets)).toEqual(['new.html has no budget in .github/budgets.json']);
  });
});
