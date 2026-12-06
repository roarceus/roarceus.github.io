/**
 * The hold on the 2D map (#185). The map is in the server HTML, so without this it shows from the first
 * paint until the lazy 3D scene draws, a flash of the wrong picture. When 3D is likely (WebGL2), a
 * classic script in the head marks `<html data-hold3d>` before the first paint, and the map's CSS hides it
 * while the mark is there, leaving the stage's ground. The loader takes the mark off as soon as 3D draws
 * or can't run; the script itself takes it off after `HOLD_MS`, so a slow network never leaves the
 * stage empty. Without JavaScript the script doesn't run and the map shows as before.
 */

const ATTRIBUTE = 'data-hold3d';

/** How long the map waits for 3D at most, from the head script. */
export const HOLD_MS = 6000;

/** Inline in the head (index.astro), so it runs before the first paint; the CSP allows it by hash. */
export const HOLD_SCRIPT = `(function(){if(!('WebGL2RenderingContext' in window))return;var d=document.documentElement;d.setAttribute('${ATTRIBUTE}','');setTimeout(function(){d.removeAttribute('${ATTRIBUTE}')},${String(HOLD_MS)})})();`;

/** Lets the 2D map show: 3D has drawn, or won't. */
export function releaseHold(doc: Document): void {
  doc.documentElement.removeAttribute(ATTRIBUTE);
}
