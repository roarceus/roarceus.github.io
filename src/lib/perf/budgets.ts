// JavaScript budgets (stage-3 plan, Task 6c). Pure functions over built HTML and JS text, so they run
// in unit tests and in .github/scripts/check-budgets.mjs, which reads the files and gzips them.

export interface Measured {
  /** Island component and renderer code with its static imports, minus the shared React runtime. */
  islandBytes: number;
  /** Everything the dashboard page runs at startup (all scripts and their static imports). */
  startupBytes: number;
  /** The lazy 3D scene chunk and what it imports beyond startup (stage-4 Task 6). */
  sceneBytes: number;
  /** The pod room's chunk (#191), which the scene loads on a step inside, beyond the scene's own code. */
  roomBytes: number;
  /** The ship's steering (#329), which taking the helm loads, beyond the scene's own code. */
  helmBytes: number;
  /** The flight out of the container (#312), which only a first visit loads, beyond the scene's own code. */
  arrivalBytes: number;
  /** The bay around the harbor (#339), which loads after the scene shows, beyond the scene's own code. */
  bayBytes: number;
  /** The animals (#340), which the bay loads once it stands, beyond the scene's and the bay's code. */
  animalBytes: number;
  /** The clouds and the breeze (#371), which the bay loads too, beyond the scene's and the bay's code. */
  airBytes: number;
  /** The islands' landmarks (#343), which load after the scene shows, beyond the scene's own code. */
  landmarkBytes: number;
  /** My booth on `personal` (#344), which loads after the landmarks, and its cards, which the first visit loads. */
  boothBytes: number;
  boothCardBytes: number;
  /** Losing the connection (#341), which loads with the helm, and the bottle's message, which reading it loads. */
  signalBytes: number;
  bottleBytes: number;
  /** The harbor's sound (#350), which only turning it on loads. */
  soundBytes: number;
  /** The arrival card and the turn of the light (#362), which load after the arrival and for whoever wants it. */
  introBytes: number;
  /** What the terminal suggests (#361), which loads when it opens. */
  suggestBytes: number;
  /** The game commands' chunk (Stage 6), which the first game verb loads, beyond startup. */
  gameBytes: number;
  /** Startup scripts per production page, keyed by its path in `dist/`. */
  pages: Record<string, number>;
}

export type Budgets = Measured;

const unique = (urls: string[]): string[] => [...new Set(urls)];
const attr = (html: string, pattern: RegExp): string[] =>
  [...html.matchAll(pattern)].map((m) => String(m[1]));

/** Island component and renderer URLs (`<astro-island>` attributes). */
export function islandEntries(html: string): string[] {
  const tags = attr(html, /<astro-island\b([^>]*)>/gi);
  return unique(tags.flatMap((tag) => attr(tag, /\b(?:component|renderer)-url="([^"]+)"/gi)));
}

/** Every script URL a page loads at startup, and the bodies of its inline scripts (JSON-LD excluded). */
export function startupScripts(html: string): { entries: string[]; inline: string[] } {
  const tags = [
    ...html.matchAll(
      /<link\b[^>]*\brel="modulepreload"[^>]*\bhref="([^"]+)"[^>]*>|<script\b[^>]*\bsrc="([^"]+)"[^>]*>/gi,
    ),
  ].map((m) => String(m[1] ?? m[2]));
  // Any case, and end tags the way browsers read them (`</script >`, `</script\n foo>`), so no script
  // goes uncounted.
  const inline = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\b[^>]*>/gi)]
    .filter((m) => !/\bsrc=|application\/ld\+json/i.test(String(m[1])))
    .map((m) => String(m[2]));
  return { entries: unique([...tags, ...islandEntries(html)]), inline };
}

/** Static import and re-export specifiers. Dynamic `import()` is left out: those chunks load later. */
export function staticImports(code: string): string[] {
  // The string must follow `import`/`export` directly or after `from`, so `import("x")` never matches.
  const found = [...code.matchAll(/\b(?:import|export)\s*(?:[\w*${}\s,]*?\bfrom\s*)?["']([^"']+)["']/g)];
  return found.filter((m) => code[m.index - 1] !== '.').map((m) => String(m[1]));
}

/**
 * Dynamic `import()` specifiers: chunks that load later, on demand. Quotes or a plain template literal
 * (the minifier writes import(`./x.js`)).
 */
export function dynamicImports(code: string): string[] {
  return [...code.matchAll(/\bimport\(\s*(["'`])([^"'`$]+)\1\s*\)/g)].map((m) => String(m[2]));
}

/**
 * The lazy chunks whose URL matches `match`, imported dynamically from `startup`, and everything they
 * import statically that startup doesn't already load (the shared React runtime, for one).
 */
export function lazyGraph(startup: string[], match: RegExp, read: (url: string) => string): string[] {
  const entries = startup.flatMap((url) =>
    dynamicImports(read(url))
      .map((spec) => new URL(spec, `https://site${url}`).pathname)
      .filter((path) => match.test(path)),
  );
  return collectGraph(entries, read).filter((url) => !startup.includes(url));
}

/** URLs reachable from `entries` through static imports, each once, in the order they are found. */
export function collectGraph(entries: string[], read: (url: string) => string): string[] {
  const seen: string[] = [];
  const queue = [...entries];
  for (let url = queue.shift(); url !== undefined; url = queue.shift()) {
    if (seen.includes(url)) continue;
    seen.push(url);
    for (const spec of staticImports(read(url))) queue.push(new URL(spec, `https://site${url}`).pathname);
  }
  return seen;
}

/** One message per limit that `measured` exceeds; empty when everything fits. */
export function checkBudgets(measured: Measured, budgets: Budgets): string[] {
  const problems: string[] = [];
  if (measured.islandBytes > budgets.islandBytes)
    problems.push(
      `island code is ${String(measured.islandBytes)} bytes gzipped, over the ${String(budgets.islandBytes)} budget`,
    );
  if (measured.startupBytes > budgets.startupBytes)
    problems.push(
      `dashboard startup is ${String(measured.startupBytes)} bytes gzipped, over the ${String(budgets.startupBytes)} budget`,
    );
  if (measured.sceneBytes === 0) problems.push('the 3D scene chunk was not found in the dashboard build');
  else if (measured.sceneBytes > budgets.sceneBytes)
    problems.push(
      `3D scene chunk is ${String(measured.sceneBytes)} bytes gzipped, over the ${String(budgets.sceneBytes)} budget`,
    );
  if (measured.roomBytes === 0) problems.push('the 3D room chunk was not found in the dashboard build');
  else if (measured.roomBytes > budgets.roomBytes)
    problems.push(
      `3D room chunk is ${String(measured.roomBytes)} bytes gzipped, over the ${String(budgets.roomBytes)} budget`,
    );
  if (measured.helmBytes === 0) problems.push('the helm chunk was not found in the dashboard build');
  else if (measured.helmBytes > budgets.helmBytes)
    problems.push(
      `helm chunk is ${String(measured.helmBytes)} bytes gzipped, over the ${String(budgets.helmBytes)} budget`,
    );
  if (measured.arrivalBytes === 0) problems.push('the arrival chunk was not found in the dashboard build');
  else if (measured.arrivalBytes > budgets.arrivalBytes)
    problems.push(
      `arrival chunk is ${String(measured.arrivalBytes)} bytes gzipped, over the ${String(budgets.arrivalBytes)} budget`,
    );
  if (measured.bayBytes === 0) problems.push('the bay chunk was not found in the dashboard build');
  else if (measured.bayBytes > budgets.bayBytes)
    problems.push(
      `bay chunk is ${String(measured.bayBytes)} bytes gzipped, over the ${String(budgets.bayBytes)} budget`,
    );
  if (measured.animalBytes === 0) problems.push('the animals chunk was not found in the dashboard build');
  else if (measured.animalBytes > budgets.animalBytes)
    problems.push(
      `animals chunk is ${String(measured.animalBytes)} bytes gzipped, over the ${String(budgets.animalBytes)} budget`,
    );
  if (measured.airBytes === 0) problems.push('the clouds chunk was not found in the dashboard build');
  else if (measured.airBytes > budgets.airBytes)
    problems.push(
      `clouds chunk is ${String(measured.airBytes)} bytes gzipped, over the ${String(budgets.airBytes)} budget`,
    );
  if (measured.landmarkBytes === 0) problems.push('the landmarks chunk was not found in the dashboard build');
  else if (measured.landmarkBytes > budgets.landmarkBytes)
    problems.push(
      `landmarks chunk is ${String(measured.landmarkBytes)} bytes gzipped, over the ${String(budgets.landmarkBytes)} budget`,
    );
  if (measured.boothBytes === 0) problems.push('the booth chunk was not found in the dashboard build');
  else if (measured.boothBytes > budgets.boothBytes)
    problems.push(
      `booth chunk is ${String(measured.boothBytes)} bytes gzipped, over the ${String(budgets.boothBytes)} budget`,
    );
  if (measured.boothCardBytes === 0)
    problems.push('the booth card chunk was not found in the dashboard build');
  else if (measured.boothCardBytes > budgets.boothCardBytes)
    problems.push(
      `booth card chunk is ${String(measured.boothCardBytes)} bytes gzipped, over the ${String(budgets.boothCardBytes)} budget`,
    );
  if (measured.signalBytes === 0) problems.push('the signal chunk was not found in the dashboard build');
  else if (measured.signalBytes > budgets.signalBytes)
    problems.push(
      `signal chunk is ${String(measured.signalBytes)} bytes gzipped, over the ${String(budgets.signalBytes)} budget`,
    );
  if (measured.bottleBytes === 0) problems.push('the bottle chunk was not found in the dashboard build');
  else if (measured.bottleBytes > budgets.bottleBytes)
    problems.push(
      `bottle chunk is ${String(measured.bottleBytes)} bytes gzipped, over the ${String(budgets.bottleBytes)} budget`,
    );
  if (measured.introBytes === 0)
    problems.push('the arrival card and turn chunks were not found in the dashboard build');
  else if (measured.introBytes > budgets.introBytes)
    problems.push(
      `arrival card and turn chunks are ${String(measured.introBytes)} bytes gzipped, over the ${String(budgets.introBytes)} budget`,
    );
  if (measured.soundBytes === 0) problems.push('the sound chunk was not found in the dashboard build');
  else if (measured.soundBytes > budgets.soundBytes)
    problems.push(
      `sound chunk is ${String(measured.soundBytes)} bytes gzipped, over the ${String(budgets.soundBytes)} budget`,
    );
  if (measured.suggestBytes === 0)
    problems.push('the suggestions chunk was not found in the dashboard build');
  else if (measured.suggestBytes > budgets.suggestBytes)
    problems.push(
      `suggestions chunk is ${String(measured.suggestBytes)} bytes gzipped, over the ${String(budgets.suggestBytes)} budget`,
    );
  if (measured.gameBytes === 0) problems.push('the game chunk was not found in the dashboard build');
  else if (measured.gameBytes > budgets.gameBytes)
    problems.push(
      `game chunk is ${String(measured.gameBytes)} bytes gzipped, over the ${String(budgets.gameBytes)} budget`,
    );
  for (const [page, bytes] of Object.entries(measured.pages)) {
    const limit = budgets.pages[page];
    if (limit === undefined) problems.push(`${page} has no budget in .github/budgets.json`);
    else if (bytes > limit)
      problems.push(`${page} scripts are ${String(bytes)} bytes gzipped, over the ${String(limit)} budget`);
  }
  return problems;
}
