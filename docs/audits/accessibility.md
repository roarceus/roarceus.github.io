# Accessibility audit

Two audits, the newest first. The bar in both is WCAG 2.2 level A and AA: every failure gets a fix with a test, and
cosmetic items are only listed.

- [Stage 8](#stage-8-the-harbor), 2026-12-28: the finished harbor.
- [Stage 7](#stage-7-the-site-before-the-harbor), 2026-12-15: the site before it, with the screen reader checklists.

## Stage 8: the harbor

Stage 8, Task 13 Step 1 ([#315](https://github.com/roarceus/roarceus.github.io/issues/315)), 2026-12-27 and 2026-12-28, on
`main` after PR #374.

**Result:** axe found nothing on any page or state. By hand and from screenshots I found five failures, all fixed.

### What was checked

| Check                                | Where                                                                                                                                                                                                                                                                                                                                                            | How                                                                                                                                                                   |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Axe, WCAG A and AA, with target size | `/` in 3D in about 30 states: home, arrival card, turn of the light, Explore and its sections, hidden buttons, every kind of details, booth, bottle, contact and its error, container, object list, terminal, table, error, suggestions, helm, failing, scaled, paused. The 2D map in 11 states. Plain view, updates, a project, an update, privacy, thanks, 404 | 1280x800 and 375x812, then 640x400 (200% zoom), 320x256 and 320x200 (400%)                                                                                            |
| Keyboard only                        | Arrival, card, buttons, 3D and 2D map, details, prompt and suggestions, container, booth, bottle, helm, plunger, contact, and every other page                                                                                                                                                                                                                   | Tab through every stop at 1280x800, 375x812, and 640x400, parts at 320x256: order, a visible ring, not covered, no trap. Shift+Tab back in a pod and in the container |
| Contrast                             | The same states at 1280x800 and 375x812, and the turn's six stops at 320x568, 360x740, 768x1024, and 844x390 too                                                                                                                                                                                                                                                 | From screenshots: each letter's width of text against the pixels really behind it. The turn over many frames, still and moving                                        |
| Zoom, reflow, text spacing           | The sizes above; the rule's spacing on every page                                                                                                                                                                                                                                                                                                                | Sideways scroll, cut or covered content                                                                                                                               |
| Reduced motion                       | The system's setting and `Pause motion`, from the start and turned on midway                                                                                                                                                                                                                                                                                     | Pixels that change between frames: none, in 13 states                                                                                                                 |

The audit ran in Chromium on Windows, on a real graphics card. The new tests ran in Chromium and WebKit locally; Firefox
runs them on CI.

### Failures

| #   | Rule                                          | What was wrong                                                                                                                                                                    | Fix                                                                                                                                                             | Test            |
| --- | --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| 1   | 2.4.7 Focus Visible (AA)                      | The buttons at the bottom drew their ring outside their edge, where the group cuts it off. `Explore` showed no ring at all, the others only the sides                             | The ring lies inside, as it was meant to                                                                                                                        | `a11y.spec.ts`  |
| 2   | 2.4.7, 1.4.11 Non-text Contrast (AA)          | On the 2D map the plunger's ring was dark on dark water                                                                                                                           | The light ring of the other controls                                                                                                                            | `a11y.spec.ts`  |
| 3   | 2.4.7, 1.4.3 Contrast (AA)                    | A pod that a skill filter dims also dimmed its own ring and name on focus, to 25%                                                                                                 | Only the pod dims                                                                                                                                               | `a11y.spec.ts`  |
| 4   | 1.4.10 Reflow, 2.4.11 Focus Not Obscured (AA) | At 400% zoom the arrival card took the two columns of a phone on its side: its top was cut off, and three of its four buttons couldn't be reached                                 | Two columns only from 480px wide. Below that it's one column, and the page scrolls to all of it                                                                 | `a11y.spec.ts`  |
| 5   | 1.4.3 Contrast (AA)                           | In the turn of the light on narrow phones, the words can lie over the lighthouse or the raft's light bubble: 3.68:1 of 4.5 at 320x568, and 2.88:1 of 3 for a name over the bubble | A taller shade under the words, on upright phones only, approved from pictures on 2026-12-28. The worst I measured is 5.46:1 for the line and 4.68:1 for a name | `intro.spec.ts` |

Not a rule, but fixed along with it: with reduced motion, the camera could stop too close inside a container
([#376](https://github.com/roarceus/roarceus.github.io/issues/376)).

### Not failures, by the rules' exceptions

- **A crashing pod on the 2D map rocks until it's healed** (2.2.2). Only a visitor's own action starts it, `Self-heal` ends it,
  and it's still with reduced motion.
- **A dimmed pod** itself stays at 25%. That's the filter's message, kept in Stage 7.
- **`Back` with nowhere to go back to** is 3.28:1. Disabled controls are exempt.

### Listed, not fixed

I went through this list for 1.0.0 (#404) and accept what is left, each for its reason.

- At 320x200, Tab in Firefox can leave a button of the arrival card half in view: it doesn't scroll to what's already partly there. The rule asks for
  a part in view only, and a script that scrolls would fight the browser.
- On phones the row of sections slides sideways, so the button in focus can be partly cut (`Certifications`, `Step inside`). It's never
  hidden whole, and the cut shows that the row goes on.
- In the turn, the raft can cover part of a certificate's name at 320px wide and at 844x390. The turn lasts
  seconds, and the name is in full before and after it.
- The command line in the phone's window scrolls sideways in its own box, which takes focus. A command is
  one line, as in a real terminal.
- The job line under my name is cut with an ellipsis at 320px, and at 375px with the widest text spacing. The plain view has it in full.
- At 320x256 the warning about a weak connection passes over the helm's `Shift` key for a moment. That's a 1280x1024 window
  at 400% zoom, and the warning goes by itself.

### Not tested

- A real phone or tablet, and iOS Safari. WebKit on Windows stands in for it.
- Screen readers: NVDA passed in Chrome in Stage 7, and I didn't repeat it for the harbor. What came since (the booth, the bottle,
  the card, the suggestions, the plunger) was only checked for its names and roles.
- Real browser zoom (the sizes above stand in for it), Windows high contrast mode, and speech input.

## Stage 7: the site before the harbor

Stage 7, Task 5 Step 1 ([#264](https://github.com/roarceus/roarceus.github.io/issues/264)), 2026-12-15, on
0.8.0 plus the fixes below.

**Result:** eight failures found, all fixed. I ran the NVDA checklist in Chrome on the PR's preview
(2026-12-15) and found no problems. NVDA with Firefox and VoiceOver were not run, by choice: the
[checklists](#screen-reader-checklists) at the end are kept for reference.

### What was checked

| Check                         | Where                                                                                                                                                                             | How                                                                                                              |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Axe, every WCAG A and AA rule | `/` with 22 commands, `/plain/`, `/updates/`, two projects, an update, `/privacy/`, contact thanks, the 404 page; 320x568, 640x400, 768x1024, 1280x800                            | Any impact counts, plus axe's best practices and target size (off by default). What axe couldn't decide: by hand |
| Keyboard only                 | Skip link, chips, map, panel, pod interior and its room, terminal (completion, paging, links), contact form, game chips, plain view, every other page; 1280x800, 320x568, 640x400 | Tab and Shift+Tab through every stop: order, visible focus, traps, and where focus goes after each action        |
| Zoom and reflow               | 1280x800 at 200% (640x400) and 400% (320x200, 320x256), and 320x568                                                                                                               | Sideways scroll, cut or covered content, screenshots                                                             |
| Text spacing (1.4.12)         | The same pages and sizes                                                                                                                                                          | The rule's line, letter, word, and paragraph spacing                                                             |
| Motion                        | `/` in 3D and 2D, reduced motion off and on                                                                                                                                       | What starts by itself, how long it lasts, and how it stops                                                       |
| Contrast                      | Every text, control, map, and label pair in use, see-through ones blended                                                                                                         | Computed from the tokens; 3D pods measured from screenshot pixels                                                |

The audit ran in Chromium on Windows. The tests that came out of it also run in WebKit locally, and in
Firefox on CI.

### Failures, all fixed

| #   | Rule                        | What was wrong                                                                                                                              | Fix                                                                                                                        | Test                                |
| --- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| 1   | 2.2.2 Pause, Stop, Hide (A) | The 3D scene's kubelet heartbeats start by themselves and never end. Only the system's reduced motion setting stopped them                  | A Pause motion button in the scene's bottom right corner, at every size. It turns reduced motion on until the page reloads | `motion.test.ts`, `scene3d.spec.ts` |
| 2   | 2.4.3 Focus Order (A)       | On the desk layout, pressing a link that its own result replaces (Step inside, a name in the terminal) dropped focus to the top of the page | Focus moves to the box the link was in, after keyboard presses only                                                        | `DetailPanel.interior`, `dashboard` |
| 3   | 2.5.3 Label in Name (A)     | A selected certificate shows `CKAD in-progress` on the map, but its name was `certificate ckad`                                             | The name holds the text it shows                                                                                           | `objects.test.ts`, `a11y.spec.ts`   |
| 4   | 1.4.10 Reflow (AA)          | At 400% zoom the details window took its landscape half: 158px wide, one letter per line on its buttons, 27 pages                           | Half width only from 480px                                                                                                 | `a11y.spec.ts`                      |
| 5   | 1.4.11 Non-text Contrast    | Finished pods on the two old (cordoned) nodes were about 2.5:1 on their platform                                                            | Opacity 0.6 instead of 0.45, in 2D (3.5:1) and 3D; a pod that fails there shows in full                                    | `tokens.test.ts`, `build.test.ts`   |
| 6   | 1.4.12 Text Spacing (AA)    | Wider letters broke the window's Previous, Next, and Close buttons mid-word                                                                 | They never wrap                                                                                                            | `a11y.spec.ts`                      |
| 7   | 2.4.11 Focus Not Obscured   | On phones, Shift+Tab from the details window reaches map links fully under it, and Esc moved focus away instead of showing them             | Esc closes the window and focus stays on the link                                                                          | `phone.spec.ts`                     |
| 8   | 2.5.8 Target Size (AA)      | Links in the phone window's command output were 18px tall, with no room between them                                                        | 24px links on 24px lines                                                                                                   | `a11y.spec.ts`                      |

The tests got stricter too: axe now fails on any WCAG A or AA rule, not only "serious" and "critical"
results, ten command views run at four sizes, and `tokens.test.ts` covers the map's colors.

### Not failures, by the rules' exceptions

- **Links in the desk terminal are 17px tall on 20px lines** (2.5.8). They sit in lines of output text that
  set their height, which is the rule's inline exception. Making them 24px would cost a line of the
  concept's 120px terminal.
- **Small pods on the 2D map** at 1024x700 and on phones (2.5.8): every pod also opens from a
  `get pods` link.
- **The prompt uses Tab for completion** (2.1.2): the first press completes or waits, the second lists the
  options, the third moves on, and Shift+Tab always leaves.
- **Space pages the terminal from anywhere** (2.1.4): the rule covers letters, digits, and symbols, and controls
  keep their own Space.

### Listed, not fixed

I went through this list for 1.0.0 (#404) and accept what is left, each for its reason.

- **Pods that don't match a skill filter** dim to 25% (2D) and 12% (3D). The dimming is the message, it
  lasts until Esc, and the panel lists the matches at full contrast. A strict reading of 1.4.11 could ask
  for 3:1 here too, which would make the filter hard to see. I kept the dimming (2026-12-16).
- The pause lasts until the page reloads. A saved choice would need `localStorage`. If the scene falls back
  to the 2D map while paused, the button goes with it; nothing on that map starts by itself. The system's own
  reduced motion setting lasts.
- With the widest text spacing at 1280, the role in the top bar is cut with an ellipsis; the panel shows
  it in full.
- A hovered certificate's label on the 2D map crosses the control plane's shapes. Its dark outline keeps it
  readable.
- At 400% zoom the details window shows a few lines per page, so a pod takes about seven pages. All of it can be
  reached, and the plain view has it on one page that scrolls.

### Not tested

- NVDA with Firefox, and VoiceOver on iOS: not run, by choice (2026-12-15).
- Real browser zoom (the sizes above stand in for it), Windows high contrast mode, and speech input.
- Firefox by hand: it didn't start locally then, so only CI's tests covered it. #266 covers it by hand.

### Screen reader checklists

#### NVDA on Windows (run in Chrome)

Insert is the NVDA key. Start on https://sohanpatil.dev/ (or the PR preview) at full size.

1. Load the page. The title is read, and the boot isn't read line by line.
2. Press D for each landmark or region: banner, Cluster map, Details, Terminal. Press H for each heading.
3. Tab to the scene's object list. Arrow right twice: each object says its name and details. Press Enter on a
   pod: "Showing pod ..." is read once.
4. Tab to Pause motion and press Enter: the button now says Resume motion.
5. In the Details region, press Step inside: focus lands in Details, and the result line is read.
6. In the prompt, type `kubectl get nodes` and press Enter: "kubectl get nodes: N rows" is read once, not the
   whole table. Type `kubectl get ` and press Tab twice: the options are read.
7. With NVDA+Space (browse mode), read the table in the terminal with Ctrl+Alt+arrows: column headers are
   read.
8. Press Break something, then Self-heal: each final line is read, without a flood.
9. Press Contact, then `kubectl apply` with empty fields: the error is read, and focus is on `name:`.
10. Open `/plain/` and read from the top: the headings are in order, links say where they go, and nothing
    decorative is read.

#### VoiceOver on iPhone (not run, by choice)

1. Open the site and swipe through: my name, the map's objects, and the row of buttons, in that order.
2. Double tap a pod: the details window opens, and focus is in it. Close it: focus is back on the pod.
3. Double tap Contact, then send it empty: the error is read, and the field has focus.
4. Open `/plain/` and move by headings with the rotor.
