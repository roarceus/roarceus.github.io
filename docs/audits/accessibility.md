# Accessibility audit

Stage 7, Task 5 Step 1 ([#264](https://github.com/roarceus/roarceus.github.io/issues/264)), 2026-12-15, on
0.8.0 plus the fixes below. The bar is WCAG 2.2 level A and AA: every failure is fixed with a test, and
cosmetic items are only listed.

**Result:** eight failures found, all fixed. I ran the NVDA checklist in Chrome on the PR's preview
(2026-12-15) and found no problems. NVDA with Firefox and VoiceOver were not run, by choice: the
[checklists](#screen-reader-checklists) at the end are kept for reference.

## What was checked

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

## Failures, all fixed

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

## Not failures, by the rules' exceptions

- **Links in the desk terminal are 17px tall on 20px lines** (2.5.8). They sit in lines of output text that
  set their height, which is the rule's inline exception. Making them 24px would cost a line of the
  concept's 120px terminal.
- **Small pods on the 2D map** at 1024x700 and on phones (2.5.8): every pod also opens from a
  `get pods` link.
- **The prompt uses Tab for completion** (2.1.2): the first press completes or waits, the second lists the
  options, the third moves on, and Shift+Tab always leaves.
- **Space pages the terminal from anywhere** (2.1.4): the rule covers letters, digits, and symbols, and controls
  keep their own Space.

## Listed, not fixed

- **Pods that don't match a skill filter** dim to 25% (2D) and 12% (3D). The dimming is the message, it
  lasts until Esc, and the panel lists the matches at full contrast. A strict reading of 1.4.11 could ask
  for 3:1 here too, which would make the filter hard to see. I kept the dimming (2026-12-16).
- The pause lasts until the page reloads. A saved choice would need `localStorage`. If the scene falls back
  to the 2D map while paused, the button goes with it; nothing on that map starts by itself.
- With the widest text spacing at 1280, the role in the top bar is cut with an ellipsis; the panel shows
  it in full.
- A hovered certificate's label on the 2D map crosses the control plane's shapes. It has a dark outline.
- A node with one pod is read as `1 pods`.
- At 400% zoom the details window shows a few lines per page, so a pod takes about seven pages.

## Not tested

- NVDA with Firefox, and VoiceOver on iOS: not run, by choice (2026-12-15).
- Real browser zoom (the sizes above stand in for it), Windows high contrast mode, and speech input.
- Firefox by hand: it didn't start locally then, so only CI's tests covered it. #266 covers it by hand.

## Screen reader checklists

### NVDA on Windows (run in Chrome)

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

### VoiceOver on iPhone (not run, by choice)

1. Open the site and swipe through: my name, the map's objects, and the row of buttons, in that order.
2. Double tap a pod: the details window opens, and focus is in it. Close it: focus is back on the pod.
3. Double tap Contact, then send it empty: the error is read, and the field has focus.
4. Open `/plain/` and move by headings with the rotor.
