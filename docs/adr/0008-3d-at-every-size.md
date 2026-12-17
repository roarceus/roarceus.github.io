# 0008. 3D at every size, and phones show only the cluster

- **Status:** accepted; amended by [0014](0014-the-harbor-is-the-design.md) (the side panel becomes a floating card)
- **Date:** 2026-12-04
- **Deciders:** Sohan Patil

## Context

[ADR 0005](0005-3d-cluster-one-screen.md) loaded 3D, and the one-screen layout, only in windows at least
1024x700. A laptop browser with a bookmarks bar is often under 700px tall, so on an ordinary laptop I got the
old layout and the 2D map. The concept keeps its layout in small windows.
[ADR 0007](0007-concept-is-the-design.md) (exception 3) gave phones a scrolling stack with the 2D map. A mockup
showed nodes 17 to 28px tall at 320px and a map mostly empty.

## Decision

1. **From 900px wide (the concept's breakpoint), the concept's one-screen layout with 3D, at any height.** In a
   window under 560px tall the page itself scrolls, so nothing is cut off (WCAG 1.4.10).
2. **Under 900px (phones, upright tablets, 200% zoom on a laptop) the page is only the 3D cluster,** full
   screen, with no page scroll: no side panel and no terminal. Tapping an object opens its details in a window
   over the lower part of the scene, with a close button; long content pages. Contact opens in the same window.
   One row of buttons (the chips' names) runs along the bottom, because About, Skills, and Updates have nothing
   to tap. The nodes take an upright arrangement.
3. **The 2D map stays as the fallback** for browsers without WebGL2, a lost context, and no JavaScript.

This replaces ADR 0005's size rule and its "3D on phones too" rejection, ADR 0006's size rule, and ADR 0007's
exception 3.

## Alternatives considered

- **The scrolling stack with the 2D map (ADR 0007, exception 3):** cheaper to load, but it scrolls and the map
  is hard to read and tap on a phone.
- **Scene, panel, and prompt together on a phone screen:** fits, but each part gets about 200px.

## Consequences

- Phones download the 3D chunk (about 150 KB gzipped), after the page settles. A mockup scored 80 to 90 on
  Lighthouse's mobile profile against our limit of 90, so phones get lighter graphics. If that isn't enough we
  decide with the numbers; the limit doesn't move quietly.
- Two PRs: the desktop layout (#174), then the phone view (#151). Between them, windows under 900px keep the old
  layout, behind the `clusterDashboard` flag.
