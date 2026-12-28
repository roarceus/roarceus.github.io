// JavaScript budgets (stage-3 plan, Task 6c): `node .github/scripts/check-budgets.mjs dist dist-dashboard`.
// Measures, gzipped: the dashboard's island code (components and renderers with their static imports,
// minus the shared react-runtime chunk), everything the dashboard runs at startup, the lazy 3D scene
// chunk (stage-4 Task 6), and the startup
// scripts of the production home and plain pages. Fails over the limits in .github/budgets.json.
// `--print` only prints the measurements as JSON (for setting the budgets).
import { appendFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

import {
  checkBudgets,
  collectGraph,
  islandEntries,
  lazyGraph,
  startupScripts,
} from '../../src/lib/perf/budgets.ts';

const args = process.argv.slice(2);
const print = args.includes('--print');
const [prod, dashboard] = args.filter((a) => !a.startsWith('--'));
if (!prod || !dashboard) {
  console.error('usage: check-budgets.mjs <production build dir> <dashboard build dir> [--print]');
  process.exit(2);
}

const gz = (text) => gzipSync(text, { level: 9 }).length;
const reader = (dir) => (url) => readFileSync(join(dir, url.replace(/^\//, '')), 'utf8');
const sum = (dir, urls) => urls.reduce((total, url) => total + gz(reader(dir)(url)), 0);
const startupGraph = (dir, page) =>
  collectGraph(startupScripts(readFileSync(join(dir, page), 'utf8')).entries, reader(dir));
const startup = (dir, page) => {
  const { inline } = startupScripts(readFileSync(join(dir, page), 'utf8'));
  return sum(dir, startupGraph(dir, page)) + inline.reduce((t, body) => t + gz(body), 0);
};

const home = readFileSync(join(dashboard, 'index.html'), 'utf8');
const island = collectGraph(islandEntries(home), reader(dashboard)).filter(
  (url) => !/\/react-runtime\./.test(url),
);
const atStartup = startupGraph(dashboard, 'index.html');
// The lazy 3D scene (stage-4 Task 6): three.js and our scene code, beyond what startup loads.
const scene = lazyGraph(atStartup, /\/Scene3D\./, reader(dashboard));
const bay = lazyGraph(scene, /\/bay\./, reader(dashboard)).filter((url) => !atStartup.includes(url));
const helm = lazyGraph(scene, /\/helm\./, reader(dashboard)).filter((url) => !atStartup.includes(url));
const measured = {
  islandBytes: sum(dashboard, island),
  startupBytes: startup(dashboard, 'index.html'),
  sceneBytes: sum(dashboard, scene),
  // The pod room (#191), which the scene loads on a step inside, beyond the scene and startup.
  roomBytes: sum(
    dashboard,
    lazyGraph(scene, /\/room\./, reader(dashboard)).filter((url) => !atStartup.includes(url)),
  ),
  // The ship's steering (#329), which taking the helm loads.
  helmBytes: sum(dashboard, helm),
  // The flight out of the container (#312), which only a first visit loads.
  arrivalBytes: sum(
    dashboard,
    lazyGraph(scene, /\/flight\./, reader(dashboard)).filter((url) => !atStartup.includes(url)),
  ),
  // The bay around the harbor (#339), which loads after the scene shows.
  bayBytes: sum(dashboard, bay),
  // The harbor's sound (#350), which only turning it on loads.
  soundBytes: sum(
    dashboard,
    lazyGraph(scene, /\/sound\./, reader(dashboard)).filter((url) => ![...atStartup, ...scene].includes(url)),
  ),
  // The animals (#340), which the bay loads once it stands.
  animalBytes: sum(
    dashboard,
    lazyGraph([...scene, ...bay], /\/animals\./, reader(dashboard)).filter(
      (url) => ![...atStartup, ...scene, ...bay].includes(url),
    ),
  ),
  // The clouds and the breeze (#371), which the bay loads too.
  airBytes: sum(
    dashboard,
    lazyGraph([...scene, ...bay], /\/air\./, reader(dashboard)).filter(
      (url) => ![...atStartup, ...scene, ...bay].includes(url),
    ),
  ),
  // What each island was, and the lines around the kinds (#343), which load after the scene shows.
  landmarkBytes: sum(
    dashboard,
    lazyGraph(scene, /\/landmarks\./, reader(dashboard)).filter((url) => !atStartup.includes(url)),
  ),
  // My booth (#344), which loads after the landmarks, and its cards, which the first visit loads.
  boothBytes: sum(
    dashboard,
    lazyGraph(scene, /\/booth\./, reader(dashboard)).filter((url) => !atStartup.includes(url)),
  ),
  boothCardBytes: sum(
    dashboard,
    lazyGraph(scene, /\/BoothCard\./, reader(dashboard)).filter((url) => !atStartup.includes(url)),
  ),
  // The plunger on its raft (#367), beyond the bay, which it waits for.
  plungerBytes: sum(
    dashboard,
    lazyGraph(scene, /\/plunger\./, reader(dashboard)).filter(
      (url) => ![...atStartup, ...scene, ...bay].includes(url),
    ),
  ),
  // Losing the connection (#341), beyond the bay and the helm it loads with, and the bottle's message, which reading it loads.
  signalBytes: sum(
    dashboard,
    lazyGraph(bay, /\/signal\./, reader(dashboard)).filter(
      (url) => ![...atStartup, ...scene, ...bay, ...helm].includes(url),
    ),
  ),
  bottleBytes: sum(
    dashboard,
    lazyGraph(scene, /\/BottleNote\./, reader(dashboard)).filter((url) => !atStartup.includes(url)),
  ),
  // The arrival card, which a first visit loads after the arrival, and the turn of the light, which it leads to (#362).
  introBytes: sum(dashboard, [
    ...new Set(
      [
        ...lazyGraph(atStartup, /\/ArrivalCard\./, reader(dashboard)),
        ...lazyGraph(scene, /\/turn\./, reader(dashboard)),
      ].filter((url) => ![...atStartup, ...scene].includes(url)),
    ),
  ]),
  // The terminal's suggestions (#361), which it loads when it opens.
  suggestBytes: sum(
    dashboard,
    lazyGraph(atStartup, /\/Suggestions\./, reader(dashboard)).filter((url) => !atStartup.includes(url)),
  ),
  // The game commands (Stage 6), which the first game verb loads.
  gameBytes: sum(dashboard, lazyGraph(atStartup, /\/game\./, reader(dashboard))),
  pages: Object.fromEntries(['index.html', 'plain/index.html'].map((page) => [page, startup(prod, page)])),
};

if (print) {
  console.log(JSON.stringify(measured, null, 2));
  process.exit(0);
}

const budgets = JSON.parse(readFileSync(new URL('../budgets.json', import.meta.url), 'utf8'));
const rows = [
  ['Dashboard island code (no React runtime)', measured.islandBytes, budgets.islandBytes],
  ['Dashboard startup, all scripts', measured.startupBytes, budgets.startupBytes],
  ['3D scene chunk (lazy)', measured.sceneBytes, budgets.sceneBytes],
  ['3D room chunk (lazy)', measured.roomBytes, budgets.roomBytes],
  ['Helm chunk (lazy)', measured.helmBytes, budgets.helmBytes],
  ['Arrival chunk (lazy)', measured.arrivalBytes, budgets.arrivalBytes],
  ['Bay chunk (lazy)', measured.bayBytes, budgets.bayBytes],
  ['Animals chunk (lazy)', measured.animalBytes, budgets.animalBytes],
  ['Clouds and breeze chunk (lazy)', measured.airBytes, budgets.airBytes],
  ['Landmarks chunk (lazy)', measured.landmarkBytes, budgets.landmarkBytes],
  ['Booth chunk (lazy)', measured.boothBytes, budgets.boothBytes],
  ['Booth card chunk (lazy)', measured.boothCardBytes, budgets.boothCardBytes],
  ['Plunger chunk (lazy)', measured.plungerBytes, budgets.plungerBytes],
  ['Signal chunk (lazy)', measured.signalBytes, budgets.signalBytes],
  ['Bottle chunk (lazy)', measured.bottleBytes, budgets.bottleBytes],
  ['Sound chunk (lazy)', measured.soundBytes, budgets.soundBytes],
  ['Arrival card and turn chunks (lazy)', measured.introBytes, budgets.introBytes],
  ['Suggestions chunk (lazy)', measured.suggestBytes, budgets.suggestBytes],
  ['Game chunk (lazy)', measured.gameBytes, budgets.gameBytes],
  ...Object.entries(measured.pages).map(([page, bytes]) => [
    `Production ${page}`,
    bytes,
    budgets.pages[page],
  ]),
];
const table = [
  '| Budget | Gzipped bytes | Limit |',
  '|---|---|---|',
  ...rows.map(([name, bytes, limit]) => `| ${name} | ${String(bytes)} | ${String(limit ?? 'none')} |`),
].join('\n');
console.log(table);
if (process.env.GITHUB_STEP_SUMMARY)
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### JavaScript budgets\n\n${table}\n`);

const problems = checkBudgets(measured, budgets);
for (const problem of problems) console.error(`::error::${problem}`);
process.exit(problems.length === 0 ? 0 : 1);
