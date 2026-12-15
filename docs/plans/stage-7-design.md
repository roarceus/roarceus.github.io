# Stage 7: Hardening design

_Written 2026-12-13. Status: approved 2026-12-13 (with the privacy copy and the HTML-file method)._

Stage 7 takes the site to 1.0.0 (SPEC §11): the game's rough edges fixed, a slow-computer fallback that
works, a privacy page and the other launch items (SPEC §10b "Launch"), and full accessibility,
performance, cross-browser, content, and docs passes.

## 1. Intent

1.0.0 is the version I send to recruiters without hedging. That means three things: every game command
behaves the way kubectl and the rest of the game lead a visitor to expect (no dead ends like the
missing badges link, no being thrown out of a pod by a typo), the page never freezes on a weak machine,
and the content and launch basics (privacy, search, the old site's redirect, an uptime alert) are done.

**Anti-goals:** new game features beyond the seven designed issues; redesigning anything already
approved; lowering a test, budget, or coverage threshold to get a release out.

## 2. Decisions (2026-12-13, from my answers)

**Changed 2026-12-14:** Stage 7 releases `0.8.0`, not `1.0.0`; the launch items still ship in Stage 7.
A new Stage 8 refreshes the main UI (concept first, no feature changes); which stage ships `1.0.0` is
open (SPEC §11). Where this document says 1.0.0 below, read 0.8.0.

- **1.0.0 waits for the launch items** (privacy page, Search Console and sitemap, the old `/portfolio`
  redirect, an uptime alert, README screenshot). They ship in Stage 7, not after.
- **#235: option 1 only.** The fallback counts slow frames properly, so a steady 1 fps (or slower)
  moves to the 2D map within about 5 s. No software-renderer guard by screen size (option 3).
- **#257 to #261 are one task and one PR** that closes all five; split in two only past about 500
  changed lines (then #257 to #259, and #260 with #261).
- **One ADR (0012) for both concept departures:** #256's Self-heal chip and #260's corner text.
- **The dashboard WebKit flakes stay out of scope** and stay known issues, unless the cross-browser
  check finds one a visitor can see.
- **Out of Stage 7:** Dependabot triage, TypeScript 7 (#123), the 2D map's small pods (WCAG 2.5.8
  exception, already accepted).

The seven issues are already designed and approved: their bodies are the design (#235, #256 to #261).
This document doesn't repeat them; it adds what each PR needs beyond the issue.

## 3. Approaches

How to order the stage:

1. **Behavior first, audits last (chosen).** Fix the game and the fallback, then build the privacy
   page, then audit the finished site, then review content and docs, then release. The audits see the
   UI that ships, so nothing is audited twice.
2. Audits first, then fixes. Finds problems early, but every game PR after the audit changes what was
   audited, so the a11y and cross-browser passes would need a second round.
3. Interleave (audit each area right after its fix). Smaller loops, but the full-site checks (Lighthouse,
   every page in every browser) only make sense once, on the whole site.

## 4. Tasks and PR order

| Task | What                                                                   | Closes                       | PR title (draft)                                                           |
| ---- | ---------------------------------------------------------------------- | ---------------------------- | -------------------------------------------------------------------------- |
| 1    | Game and command fixes, batched; ADR 0012                              | #257, #258, #259, #260, #261 | `fix(game): fix scale-down, badges, pod errors, and add get ns and deploy` |
| 2    | Self-heal heals what Break something broke                             | #256                         | `feat(game): make self-heal heal what break something broke`               |
| 3    | Low-fps fallback catches 1 fps and slower                              | #235                         | `perf(cluster): fall back from 3d at 1 fps or slower`                      |
| 4    | Privacy page and launch code (footer link, weekly link check fix #134) | new issue, #134              | `feat(plain): add a privacy page`                                          |
| 5    | Accessibility, performance, and cross-browser audit, with fixes        | new issues                   | `fix(a11y): ...` and others, one PR per audit's batch of findings          |
| 6    | Content review together                                                | new issue                    | `fix(content): ...`                                                        |
| 7    | Docs pass, launch checks, sign-off, release 1.0.0                      | new issue                    | `docs(docs): sign off stage 7`, then release PR with `Release-As: 1.0.0`   |

One PR per task, except Task 5 (one PR per audit's findings, batched, never one per finding). Every PR
merges to `main` complete; nothing needs a feature flag (Stage 6's retrospective: flag only what can sit
half done). Release-please's PR stays open until the sign-off, as in earlier stages.

## 5. Task notes beyond the issues

### Task 1 (#257 to #261)

- **#259** is the riskiest: `run.ts` must stop reading a missing `result.pod` as "left the pod". The
  rule: only `exit`, Esc, and the breadcrumb change `$insidePod`; any other result leaves it as it
  was. Check every result source (parser errors, registry misses, unknown verbs, pipes, eggs, game
  commands) with a unit test each.
- **#258's reset** touches `lib/state/progress.ts`, the only `localStorage` user (try/catch already).
  It also clears the explored list, so the about view's percent and the `cluster explored` badge reset.
- **#260 and #261** add resource words. `lib/analytics/events.ts` `RESOURCES` already has `deploy`;
  add `namespaces` (`ns`, `namespace`, `namespaces`) so their events count by resource.
- **ADR 0012** records #256 and #260 as departures from the concept (ADR 0007, "the concept is the
  design"): what the concept shows, what we show, and why.
- README commands list gains `get namespaces`, `get deployments`, `describe deploy`, `describe
namespace`, `delete badges --all`.

### Task 2 (#256)

As the issue says. Multi-pod `delete pod a b c` reuses today's `delete pod` steps per pod, in crash
order. Axe mid-heal and after, at 320, 768, and 1280, motion on and off.

### Task 3 (#235)

Option 1 in `scene3d/fps.ts`: an isolated stall still counts at most 100 ms, but a gap counts at its
full length when the frames before it were slow too; a hidden tab is told apart with `document.hidden`
instead of `MAX_GAP`. The acceptance criteria and test approach are the issue's. The stage-4 design §10
note on the rule gets a dated line.

### Task 4 (privacy page and launch code)

**Page:** `/privacy/` (`src/pages/privacy/index.astro`), a text page in the same shell as
`/contact/thanks/` (`BaseLayout`, `max-w-3xl`, one `h1`, `h2` per part, `max-w-prose` paragraphs). It is
indexed and in the sitemap. The text lives in `src/content/` (schema-validated), not in the component.

**Where it's linked:** a `Privacy` link in `SiteFooter` on every page, beside "Source on GitHub", and
one line under both contact forms (plain and the dashboard's manifest): "Your message goes to
Web3Forms, which emails it to me. Privacy." Phones on `/` show only the 3D cluster with no footer
(ADR 0008), so there the page is reached through the plain view, as every other page is.

**States by width:** one column at every width; 320 has 16px side padding (`px-4`), 768 and up `px-8`;
the text column caps at `max-w-prose`, so at 1280 and 2560 it sits centered with the footer below. No
interactive parts besides links (44px tall touch targets, as the thanks page's link).

**Copy draft (needs my approval; human-writing rules apply):**

> **Privacy**
>
> This site uses no cookies and doesn't know who you are.
>
> **Visits and commands.** I count page views and which commands people run with GoatCounter. A command
> counts by its verb and resource only, like `get pods`: names, flags, and anything else you type are
> dropped. GoatCounter also sees what any website sees: the page, the site that linked here, your
> browser, your screen size, and your country. It works the country out from your IP address and
> doesn't keep the address.
>
> **Turning counting off.** Open the site once with `?count=off` at the end of the address, and this
> browser stops counting. `?count=on` turns it back on.
>
> **The contact form.** When you send a message, your name, email, and message go to Web3Forms, which
> emails them to me. I use them only to reply.
>
> **Badges.** Your badges and how much of the cluster you've explored stay in this browser. Nothing
> about them leaves your device, and `kubectl delete badges --all` clears them.
>
> Questions? Send me a message.

**Changed 2026-12-14 (approved):** the check below found differences, so the shipped copy is
`src/content/privacy.yaml`: no linking site or screen size (we never send them), the operating system and
state or region added, how long GoatCounter holds an address, Web3Forms' copy and spam filters, and a Hosting
part. `/` shows no footer at any width (the gap audit removed it), so there its contact form links the page.

The builder checks the GoatCounter and Web3Forms sentences against each service's own privacy page
before the PR and flags any difference to me.

**#134 (weekly link check failing since 2026-12-08):** read the failing lychee output, then fix the
rotted link in content (a `fix(content)` commit) or exclude it with a reason. The issue closes itself
when the next weekly run passes; the PR runs `scheduled.yml` by hand to prove it.

**Search Console (decided 2026-12-13): the HTML-file method.** I download Google's verification file and
it goes in `public/` as is (its name and contents are public by design); no layout or CSP change.
Task 4's PR adds it once I have the file, or a small follow-up PR does if I get it later.

### Task 5 (audits)

Each audit writes a short report in `docs/audits/` (what was checked, at which widths and in which
browsers, findings, what was fixed, what stays untested) and gets one issue. Findings are fixed in one
PR per audit.

- **Accessibility:** the axe matrix (`a11y.spec.ts`) gains `/privacy/` and the new commands' views;
  a keyboard-only pass of every flow (boot skip, chips, map, panel, pod interior, terminal, contact,
  plain view); NVDA with Chrome and Firefox on Windows; 200% zoom at 1280 and reflow at 320 CSS px;
  reduced motion on and off; contrast of every token pair in use. Real VoiceOver on iOS is mine to try
  if I can; otherwise it's listed as untested.
- **Performance:** Lighthouse mobile against production for `/`, `/plain/`, one project page, one
  update, and `/privacy/`; budgets unchanged; the bundle report against STATUS Budget. A real phone's
  3D speed is mine to check on my own phone (otherwise untested, as now).
- **Cross-browser:** Chrome, Edge, and Firefox on Windows, and Playwright's WebKit, at 320, 768, 1280,
  and 2560, with a checklist of every flow; mobile Safari on my iPhone with the same checklist (manual,
  by me). The known WebKit test flakes are not part of this unless a visitor can see them.

### Task 6 (content review)

A working session with me: the three open items in `docs/content-review.md` and the 10 `TODO(sohan)`
in `src/content/`. Nothing is guessed; whatever I can't answer stays as is and is listed. One
`fix(content)` PR, then rerun `pnpm og` if a project or the profile changed.

### Task 7 (docs pass, launch checks, sign-off, 1.0.0)

- **Docs pass:** README (new screenshot or GIF, commands, status 1.0.0), CONTRIBUTING, SECURITY, the
  runbooks, SPEC accuracy, `content-guide.md`.
- **Launch checks** (SPEC §10b): favicon and every OG image checked on production; sitemap submitted
  in Search Console (manual, me); the old `/portfolio` site redirects to https://roarceus.github.io/
  (a change in my other repo `roarceus/portfolio`: I make it, or I approve a PR there); an uptime
  monitor emailing me (UptimeRobot, manual, me).
- **Sign-off and release:** STATUS sign-off and retrospective; then the release PR as 1.0.0 with a
  `Release-As: 1.0.0` footer (`docs/runbooks/releasing.md`); production smoke after.

## 6. Manual steps for me

Search Console verification and sitemap submission; the `/portfolio` redirect (or approving a PR in
that repo); UptimeRobot; iPhone Safari and VoiceOver checks; the content review answers; approving the
privacy copy; merging each PR and the 1.0.0 release.

## 7. Testing

Each issue's test approach stands. Beyond them: unit tests for the privacy content schema; e2e for the
privacy page (footer link from every page kind, no horizontal scroll from 320 to 2560, axe);
a component test for the contact form's privacy line. Coverage thresholds hold.

## 8. Left to the builder

Exact file splits inside Task 1; whether Task 5's reports are one file or three; the GIF tool for the
README; the privacy content's schema shape (one entry with sections is enough).

## 9. Calls made after the builder check (mine to correct)

A reviewer read this design as the builder would. These are the answers, as my calls unless marked.

- **#256 "Failed":** the field selector matches the pods the game marks failing (crashed by `chaos
start`, `CrashLoopBackOff` or `Error`), replicas included; healthy and recovering pods never match.
  The chip stays static. The "chip that names the failing pods" fallback happens only if I say it reads
  wrong on the preview. The issue's draft acceptance criteria are final as written.
- **#259 formats follow real kubectl 1.3x output:** `get secret` prints `NAME TYPE DATA AGE` (`Opaque`,
  the key count, the same AGE rule as other resources); `-o yaml` prints `apiVersion`, `data` (base64
  values), `kind`, `metadata` (`name`, `namespace`, `creationTimestamp`), and `type`, in kubectl's
  alphabetical order. If the ConfigMap or Service views mismatch the same way, they're fixed in Task 1
  too; if that pushes past about 500 lines, they move to the second PR of the split.
- **#258 reset scope:** badges and the explored list only, the two things `progress.ts` stores. Game
  state (chaos, scale, restarts) is per visit and already gone on reload. Lines come in the badge
  catalog's order. `delete badges` without `--all` prints kubectl's
  `error: resource(s) were provided, but no name was specified`; deleting one badge by name isn't
  supported and gets the same `--all` hint.
- **#260 rows:** `projects` and `kube-system` list pods (both exist in `get.ts` today); `default`,
  `kube-node-lease`, and `kube-public` print `No resources found in <name> namespace.` and their rows
  aren't links. All five are `Active`; AGE uses the same rule as nodes. `describe namespace` shows
  `Name`, `Labels` (`kubernetes.io/metadata.name=<name>`), `Annotations: <none>`, `Status: Active`, and
  `No resource quota.` / `No LimitRange resource.`, as kubectl does. The list is code (cluster facts,
  like `kube-system.ts`), not portfolio content.
- **#261 READY during a scale:** read the live snapshot in flight, as kubectl does: `READY` and
  `AVAILABLE` count Running replicas, `UP-TO-DATE` counts every replica that exists (Terminating ones
  included, until they're gone). Unit tests pin each phase.
- **Privacy copy facts:** `?count=off` is the site's own opt-out (`lib/analytics/goatcounter.ts`), not
  GoatCounter's. If a GoatCounter or Web3Forms sentence turns out wrong, the builder rewrites it to
  match their privacy page and points it out in the PR for my approval.
- **#134 dead link:** use an archived copy if there is one, else keep the text and drop the link; tell
  me which in the PR. Excluding a link from the check needs my OK.
- **Audit bar:** fix every WCAG AA failure, any budget or Lighthouse category under its threshold, and
  any browser-only break of a flow or layout; cosmetic differences are listed, not fixed, and each
  report says which.
- **1.0.0 gate (my decision, 2026-12-13):** 1.0.0 waits for every launch item, the manual ones too.
