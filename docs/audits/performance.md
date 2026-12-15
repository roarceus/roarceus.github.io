# Performance audit

Stage 7, Task 5 Step 2 ([#265](https://github.com/roarceus/roarceus.github.io/issues/265)), 2026-12-15, on
0.8.1 in production. The bar is Lighthouse's mobile profile at 90 for performance, 95 for accessibility, best
practices, and SEO, layout shift at most 0.1, and every bundle under its budget.

**Result:** four of the five pages pass, and so does every bundle. `/` passes on CI but not reliably on a
computer with a GPU: its median there was 99 in one set of runs and 86 in the next. The cause is Chrome
compiling its own painting code in a fresh profile, not the site's code, so nothing in the site was changed.
**Whether to accept that is my call to confirm** ([below](#the-home-page-with-a-gpu)).

## What was checked

| Check                   | Where                                                                                                       | How                                                                                                       |
| ----------------------- | ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Lighthouse 13.6, mobile | `/`, `/plain/`, `/projects/asktrace/`, `/updates/launched-asktrace/`, `/privacy/` on https://sohanpatil.dev | Our `lhci` with its default throttling, in Chrome 158 on Windows (a laptop with a GPU), every run counted |
| CI's own reports        | The last run on `main` (0.8.1) and the last weekly production run                                           | Read from their artifacts                                                                                 |
| Bundles                 | The production and fixtures builds                                                                          | `check-budgets.mjs`, as CI does                                                                           |

Every address had `?count=off`, and no run sent a request to GoatCounter.

## Scores

Accessibility, best practices, and SEO were 100 in all 55 runs. Performance, every run (I was
working on the same laptop during set 1, and left it alone for set 2):

| Page                          | Set 1, five runs    | Set 2, right after             | Worst layout shift |
| ----------------------------- | ------------------- | ------------------------------ | ------------------ |
| `/`                           | 99 99 99 88 94      | 80 100 89 89 86 86 95 80 77 78 | 0                  |
| `/plain/`                     | 100 90 100 100 100  | 87 90 87 92 93                 | 0                  |
| `/projects/asktrace/`         | 100 100 100 100 100 | 100 97 98 100 100              | 0                  |
| `/updates/launched-asktrace/` | 100 100 100 100 100 | 100 99 99 100 100              | 0.003              |
| `/privacy/`                   | 100 100 100 100 100 | 100 100 100 100 100            | 0                  |

In set 2 the laptop's processor dropped to about half speed after the seventh run of `/` (Lighthouse's own
benchmark went from about 2150 to about 1100), and every later run was slower for it. The low scores of
`/` started before that.

First and largest paint came at 0.9 to 1.2 s on every page. Only total blocking time moved the scores.

## The home page with a GPU

CI's machines have no GPU, so Lighthouse there measures the 2D map: 74, 100, and 100 on `main`, and 85,
100, and 100 in the weekly run (median 100 both times; the low runs lost their time mostly in Lighthouse's
own script). On a computer with a GPU the phone profile loads the 3D scene, which no CI run has
ever measured.

There, some runs block the main thread for 200 to 350 ms more, which Lighthouse multiplies by four. What it is:

- The scene asks for its canvas (`getContext('webgl2')`), and that call waits for Chrome's graphics process. It
  usually took 5 to 14 ms, and 200 to 320 ms when it stalled.
- A trace of that process shows it busy compiling a pipeline for ordinary 2D painting
  (`skgpu::graphite`, in `addRenderPass`), sometimes for the browser's own interface instead of our page.
- A fresh browser profile, which Lighthouse always uses, hit it in 8 of 20 loads, and a reused one in 2 of 20.
- With Chrome painting the page on the processor and the scene still on the GPU, it's gone. Six runs of each,
  alternating, all at the laptop's half speed:

| `/`                   | Runs              | Median |
| --------------------- | ----------------- | ------ |
| Chrome's default      | 93 76 72 88 77 80 | 78.5   |
| Painting on processor | 97 94 89 95 95 96 | 95     |

Ruled out, each with its own runs: the throwaway context in `canUse3d`, losing that context, asking for the
high-performance GPU, and a browser that had only just started.

It happens after the page has loaded and gone quiet, so the page is already readable, and mostly on a
first visit. Avoiding it would mean moving the scene into a worker (`OffscreenCanvas`), a rewrite of how the scene
takes input and draws. Delaying 3D until Lighthouse stops measuring would only hide it.

## Bundle sizes

Gzipped bytes. No budget was raised.

| Bundle                         | Now    | Limit  | Left |
| ------------------------------ | ------ | ------ | ---- |
| Dashboard island               | 35823  | 36120  | 297  |
| Dashboard startup, all scripts | 105688 | 110628 | 4940 |
| 3D scene (lazy)                | 159548 | 160046 | 498  |
| 3D room (lazy)                 | 1074   | 1180   | 106  |
| Game commands (lazy)           | 3660   | 4022   | 362  |
| Production `/`                 | 105692 | 110628 | 4936 |
| Production `/plain/`           | 3558   | 3908   | 350  |

All are within 10 bytes of the last measurements in STATUS (#264 and earlier). The island and the scene are nearly full, so the next
feature in either has to free room first.

## Fixed

- The weekly Lighthouse check and the smoke tests opened production like a visitor, and nothing in our code
  left them out of GoatCounter. Both now opt out (`production-counts.test.ts`).

## Listed, not fixed

- `/plain/` spends most of its blocking time on layout, since it's one long page: 87 at worst, with the processor at
  half speed. Its median passes in both sets.
- GitHub Pages caches files for 10 minutes only, and we can't change that.
- Two stylesheets block the first paint (13 KB together), which still comes in about a second.
- Lighthouse counts 56 KB of the 3D scene as unused on load.
- CI can't score the 3D scene without a GPU.

## Not tested

- 3D speed on a real phone, which is the number that matters most here. Mine to check on my phone.
- Other computers with a GPU: the home page finding comes from one Windows laptop with two GPUs.
- Safari and Firefox: Lighthouse only runs in Chrome.
