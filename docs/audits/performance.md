# Performance audit

Stage 8, Task 13 step 2 ([#315](https://github.com/roarceus/roarceus.github.io/issues/315)), 2026-12-29, on the build
that becomes 0.9.0, compared with 0.8.2, which is live. [Stage 7's results](#stage-7-2026-12-15) are below.

**Result:** two things were broken, and both are fixed. The flat map never took over on a slow GPU (#382), and the harbor
held the page up while it loaded (#383). `/` on a phone with a GPU went from a Lighthouse median of 66 to 84.5: still under
90, and most of what is left is the browser's own ([why](#what-still-holds-the-page-up)). Every other page passes, memory levels
off, and a hidden or paused harbor draws nothing.

## What was checked

All on one Windows 11 laptop with an NVIDIA RTX 4050, an AMD Radeon, and a 143 Hz screen, in Chrome 159.

| Check           | How                                                                                                                          |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Lighthouse 13.6 | Our `lhci`, mobile profile, the production build and 0.8.2's own files, served from this laptop, in turns, every run counted |
| Draw calls      | The most in any frame at six sizes, with the whale up, a breeze, and a pod failing                                           |
| Frame rate      | Both GPUs and software graphics, at 1280x800 and 375x812                                                                     |
| Slowed GPU      | A shader of extra work in the scene's own canvas, at about 36, 18, 9, and 2 frames a second                                  |
| Memory          | Ten minutes at rest, then twenty rounds of the helm and of starting the scene again                                          |
| At rest         | Processor and GPU time and GPU watts against 0.8.2, with the charger in                                                      |

## Lighthouse

Accessibility, best practices, and SEO were 100 everywhere but the 404 page's SEO, 63, since it's `noindex` on purpose.
The worst layout shift was 0.005, and first and largest paint came at about 1.2 s.

| Page                                                          | Runs                            | Median |
| ------------------------------------------------------------- | ------------------------------- | ------ |
| `/` with a GPU, before the fixes                              | 65 63 66 64 66 65 66 75 71 75   | 66     |
| `/` with a GPU, after                                         | 85 85 84 86 81 84 77 88 85 83   | 84.5   |
| `/` with a GPU, 0.8.2, same day as "before"                   | 76 76 79 79 99 91 90 100 100 98 | 90.5   |
| `/` with a GPU, 0.8.2, same hour as "after"                   | 99 99 99 99 88 87 99 99 100 100 | 99     |
| `/` with software graphics (the flat map), before the fixes   | 91 92 92 92 81 88 89 92 92 92   | 92     |
| `/plain/`                                                     | 99 98 99 98 98                  | 98     |
| `/projects/asktrace/`, `/updates/`, `/privacy/`, the 404 page | 100 in every run                | 100    |

The laptop's processor ran at half speed for part of "before", so compare the medians loosely: total blocking time is the clearer
number. It fell from 1.1 to 8.5 s to 0.4 to 0.9 s, against about 0.1 to 0.5 s for 0.8.2.

### What still holds the page up

Lighthouse makes every task four times as long, so anything over 12.5 ms counts. What is left on `/`, from traces:

- **The browser's own:** the scene's WebGL context, 40 to 80 ms while Chrome's graphics process answers, and the page's first
  paint. 0.8.2 pays for both too. Freeing the test context later, or making it with the scene's settings, changed nothing.
- **Ours:** about 20 tasks of 15 to 25 ms, spread over 2.5 s. 0.8.2 has far fewer, since its scene had no bay, animals, landmarks, booth, or
  raft to build. The page answers between them. Fewer would mean drawing less, or a worker (`OffscreenCanvas`), a rewrite.

I accepted 84.5 as a known limit on 2026-12-29.

## The harbor's limits

The most drawn at once, as calls and triangles:

| Size      | At home        | From above     | At the helm     | In a container |
| --------- | -------------- | -------------- | --------------- | -------------- |
| 320x568   | 116 and 76,448 | 140 and 82,686 | 95 and 67,231   | 15 and 4,044   |
| 375x812   | 110 and 75,338 | 122 and 75,676 | 86 and 64,345   | 15 and 4,044   |
| 844x390   | 151 and 86,346 | 172 and 87,493 | 144 and 81,251  | 15 and 4,044   |
| 768x1024  | 118 and 78,474 | 153 and 83,719 | 108 and 73,308  | 15 and 4,044   |
| 1280x800  | 140 and 84,447 | 166 and 90,487 | 169 and 102,113 | 21 and 6,784   |
| 1920x1080 | 140 and 84,187 | 166 and 90,487 | 171 and 101,499 | 21 and 6,784   |
| **Limit** | 140 and 85,700 | 175 and 98,000 | none            | none           |

A phone held sideways goes over at home. Its screen is 2.16 times as wide as it is high, so ten more things are really in view: far
hills, and what stands at the edges. Nothing hidden is drawn. So it has a limit of its own since 2026-12-29, 155 calls and
87,000 triangles, and `animals.spec.ts` holds it there.

## Frame rate and memory

| Frames a second  | Arrival | At rest | A glide | Helm |
| ---------------- | ------- | ------- | ------- | ---- |
| NVIDIA, 1280x800 | 124     | 141     | 140     | 144  |
| NVIDIA, 375x812  | 131     | 142     | 138     | 142  |
| AMD, 1280x800    | 81      | 140     | 133     | 141  |
| AMD, 375x812     | 112     | 140     | 140     | 142  |

That was before the fixes. Some single frames took 50 to 160 ms, one of them for the first heartbeat's gull (fixed). With software graphics a desk draws 2 or
3 frames a second until the flat map takes over, about 4 s after the harbor shows.

Memory stayed flat for ten minutes at rest (11.7 to 12.1 MB), and leveled off at 16.7 MB over the twenty rounds. No listeners, shapes, or shaders
piled up.

## At rest

18 seconds each, visible and untouched, charger in:

|               | Processor (of one core) | GPU  | NVIDIA power | Frames drawn a second |
| ------------- | ----------------------- | ---- | ------------ | --------------------- |
| Now           | 39%                     | 9.7% | 11.9 W       | 60                    |
| 0.8.2         | 33%                     | 7.3% | 11.0 W       | 80                    |
| Motion paused | 2%                      | 0%   | 10.2 W       | 0                     |
| A blank page  | 1%                      | 0%   | 8.9 W        | 0                     |

A hidden tab draws nothing (checked in plain Chrome, since Playwright keeps its tabs visible).

## Fixed

- **The flat map never took over on a slow GPU (#382).** Not at 38, 19, 8, or 2 frames a second: the check timed the browser's ticks, which stay
  quick while the GPU falls behind. It now times each frame until the GPU is done with it. At 36 frames a second the harbor stays; at 18, 9, and 2 the
  map takes over within 3 s, and `Try 3D again` works.
- **The harbor held the page up while it loaded (#383).** It's now built, compiled, and first drawn in small steps, and phones ask for WebGL only
  after the first paint. It shows a little sooner than before: 1.97 s against 2.12 on a desk, 2.12 against 2.29 on a phone, and 2.5
  against 3.5 on a desk with software graphics. WebKit takes as long as before, 2.16 s against 2.11: it fits a whole frame into each pause, so
  there the steps are longer. What comes last pays for it: without a GPU the plunger is there about 1 s later than before (4.2 s against
  3.4 in WebKit, 6 against 4.4 in Chromium, 5 loads each), and the bay about when it was. Old and new
  pictures match in every pixel at 412x823, 844x390, and 1280x800.
- **The first gull stalled a frame** for 50 to 60 ms about 8 s in, while its shader was made. It's made with the rest now, and so are the packets'.

## Not tested

- 3D speed on a real phone, and any computer but this one.
- Safari and Firefox: Lighthouse and the traces only run in Chrome. For WebKit only the time until the harbor shows was measured.
- A real 60 Hz screen: the slow GPU at 60 Hz is only simulated, in unit tests.
- What the battery loses with the charger out: skipped on purpose, since the power it takes is measured above.
- Desk windows much wider than 16:9, which probably go over the limits at home like a sideways phone.

## Stage 7, 2026-12-15

Stage 7, Task 5 Step 2 ([#265](https://github.com/roarceus/roarceus.github.io/issues/265)), 2026-12-15, on
0.8.1 in production. The bar is Lighthouse's mobile profile at 90 for performance, 95 for accessibility, best
practices, and SEO, layout shift at most 0.1, and every bundle under its budget.

**Result:** four of the five pages pass, and so does every bundle. `/` passes on CI but not reliably on a
computer with a GPU: its median there was 99 in one set of runs and 86 in the next. The cause is Chrome
compiling its own painting code in a fresh profile, not the site's code, so nothing in the site was changed.
I accepted that as a known limit on 2026-12-15 ([why](#the-home-page-with-a-gpu)).

### What was checked

| Check                   | Where                                                                                                       | How                                                                                                       |
| ----------------------- | ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Lighthouse 13.6, mobile | `/`, `/plain/`, `/projects/asktrace/`, `/updates/launched-asktrace/`, `/privacy/` on https://sohanpatil.dev | Our `lhci` with its default throttling, in Chrome 158 on Windows (a laptop with a GPU), every run counted |
| CI's own reports        | The last run on `main` (0.8.1) and the last weekly production run                                           | Read from their artifacts                                                                                 |
| Bundles                 | The production and fixtures builds                                                                          | `check-budgets.mjs`, as CI does                                                                           |

Every address had `?count=off`, and no run sent a request to GoatCounter.

### Scores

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

### The home page with a GPU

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

### Bundle sizes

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

### Fixed

- The weekly Lighthouse check and the smoke tests opened production like a visitor, and nothing in our code
  left them out of GoatCounter. Both now opt out (`production-counts.test.ts`).

### Listed, not fixed

I went through this list for 1.0.0 (#404) and accept what is left, each for its reason.

- `/plain/` spends most of its blocking time on layout, since it's one long page: 87 at worst, with the processor at
  half speed. Its median passes in both sets.
- GitHub Pages caches files for 10 minutes only, and we can't change that.
- Two stylesheets block the first paint (13 KB together), which still comes in about a second. Without them the page
  would show unstyled first.
- Lighthouse counts 56 KB of the 3D scene as unused on load. It's the code for what comes after the first frame.
- CI can't score the 3D scene without a GPU. I measure it at home when the scene changes.

### Not tested

- 3D speed on a real phone, which is the number that matters most here. Mine to check on my phone.
- Other computers with a GPU: the home page finding comes from one Windows laptop with two GPUs.
- Safari and Firefox: Lighthouse only runs in Chrome.
