// With its extension, no alias: astro.config.mjs loads this file with plain Node to hash the script.
import { ARRIVAL } from '../../../lib/scene/arrival.ts';

/**
 * What the page decides before its first paint, in a classic script in the head.
 *
 * The hold on the 2D map (#185): the map is in the server HTML, so without this it shows from the first paint until
 * the lazy 3D scene draws, a flash of the wrong picture. When 3D is likely (WebGL2), the script marks
 * `<html data-hold3d>`, and the map's CSS hides it while the mark is there. The loader takes the mark off as soon as
 * 3D draws or can't run; the script itself takes it off after `HOLD_MS`, so a slow network never leaves the stage
 * empty. Without JavaScript the script doesn't run and the map shows as before.
 *
 * The arrival (#312): on the first visit of a session, with motion on and no `?run=`, it also marks
 * `<html data-arrival="loading">`, which shows the container (Arrival.astro). A loading screen may take longer, so the
 * map then waits up to `LOADING_MS`. The script owns the arrival's end too, so Skip and Esc work before any island
 * runs: everything else asks for it with an event (`endArrival` in `lib/state/arrival.ts`).
 */

const HOLD = 'data-hold3d';

/** How long the map waits for 3D at most, from the head script. */
export const HOLD_MS = 6000;
/** The same during the arrival. */
export const LOADING_MS = 15_000;

/**
 * Inline in the head (index.astro); the CSP allows it by hash. `late` is past `HOLD_MS`, and `away` while the visitor
 * has left the tab: coming back ends the arrival, but a tab opened in the background still gets it.
 */
export const HOLD_SCRIPT = `(function(){
if(!('WebGL2RenderingContext' in window))return;
var d=document,r=d.documentElement,late=0,away=0,seen;
function free(){r.removeAttribute('${HOLD}')}
function phase(){return r.getAttribute('${ARRIVAL.attribute}')}
function end(){
if(!phase())return;
var on=d.activeElement&&d.activeElement.closest('[data-arrival-overlay]'),name=d.querySelector('h1');
r.removeAttribute('${ARRIVAL.attribute}');r.removeAttribute('${ARRIVAL.locks}');
if(on&&name)name.focus();
if(late)free();
d.dispatchEvent(new Event('${ARRIVAL.ended}'))}
r.setAttribute('${HOLD}','');
setTimeout(function(){late=1;if(!phase())free()},${String(HOLD_MS)});
try{seen=sessionStorage.getItem('${ARRIVAL.seen}')}catch(e){}
if(seen||matchMedia('(prefers-reduced-motion: reduce)').matches||new URLSearchParams(location.search).has('run'))return;
try{sessionStorage.setItem('${ARRIVAL.seen}','1')}catch(e){}
r.setAttribute('${ARRIVAL.attribute}','loading');
setTimeout(function(){if(phase()=='loading')end()},${String(LOADING_MS)});
d.addEventListener('DOMContentLoaded',function(){if(phase())r.setAttribute('${ARRIVAL.locks}','1')});
d.addEventListener('${ARRIVAL.end}',end);
d.addEventListener('click',function(e){if(e.target.closest('[data-arrival-skip]'))end()});
d.addEventListener('keydown',function(e){if(e.key=='Escape')end()});
d.addEventListener('visibilitychange',function(){if(d.hidden)away=1;else if(away)end()})
})();`;

/** Lets the 2D map show: 3D has drawn, or won't. */
export function releaseHold(doc: Document): void {
  doc.documentElement.removeAttribute(HOLD);
}
