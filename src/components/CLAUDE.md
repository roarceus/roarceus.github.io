# Component conventions

- **Accessibility (#264):** `$reducedMotion` is the system setting or the scene's Pause motion button
  (`$motionPaused`). `RunLink` moves focus to its box only after a keyboard press
  (`:focus-visible`; `event.detail` 0 works for buttons, but not for links in Firefox). At 400% zoom a 320px wide page counts as landscape.
- **Lazy UI:** no `React.lazy` for what a test or visitor waits on: Suspense shows a loaded chunk on a
  timer that WebKit delays on a busy page (#197). Load into a store, as `DetailPanel`'s contact form does.
- **Folded cards (#304):** React sends no blur while it commits, and the browser has already dropped the focus of
  what hid when a layout effect runs, so keep the focused element in a ref (`DetailPanel`). happy-dom doesn't
  drop it: check focus moves in e2e.
- **Plain view's section links (#355):** `JumpChips` moves only its own row, never with `scrollIntoView`: on phones the row is below
  the introduction, so that pulled the page down on load. While a click scrolls the page, the mark is `held` until `scrollend`.
  Only a click's own scroll is smooth: else a link from another page scrolls through all of it, and Enter right after Tab stops short in Chromium.
- **The harbor's buttons (#359):** `$exploreOpen` and `$controlsHidden` (`lib/state/controls.ts`) with `$terminalOpen` say what is open, one
  thing at a time. The scene puts its own buttons into the island's `[data-slot]` boxes through portals, so they are outside
  the scene's region: look for them on the page. What floats at the bottom carries `[data-group]`, and `[data-dock]` is
  the whole row. A button that can go away while it has the focus uses `useKeepFocus`. The prompt's `$` stays outside its
  `<label>`: `aria-hidden` doesn't take it out of the label's text, which `getByLabel` matches.
- **Pager:** a view opened from the terminal is a store update, so passive effects run after paint;
  anything that sets what the first paint shows (`usePager`'s measure) is a layout effect (#196).
- **The way back (#380):** `$panel.trail` holds the lists that lead back. `DetailPanel` gives it to its `RunLink`s through
  `FromContext`, so any other run starts without one. A new list with rows that open something goes in `LIST_TITLES`.
- **Esc after a click (#381):** `startSceneKeys` lets go of the clicked button (in the details, my name takes the focus, with no ring), or the browser draws its ring. What moves the
  focus as something opens or closes asks `escapedByPointer()` first.
- **`Hide` and `Show details` (#385):** the focus goes from one to the other only by keyboard. After a click it must stay on neither, or the next key draws
  a ring there: `letGo`, plus forgetting `focusedRef`, since Safari gives a click's focus to the card. The contact form leaves no `Show details`.
- **Suggestions (#361):** the prompt keeps the focus, and hands each key to the chunk's `onKey` first. What both share is in
  `terminal/line.ts`, apart from the loader, so they don't import each other. The list lies over the output and `Next`, which are
  `invisible` under it, so `getByRole` finds no output while the prompt has something to suggest. `Next` renders on its own, so it
  has its own `useKeepFocus`. Without the chunk (offline) the prompt still runs commands, and Tab moves on.
- **Focus ring in a `plate` (#315):** the group cuts off what sticks out, so the ring lies inside. Never join `focusRing` with
  `-outline-offset-2`: both set the same property, and the stylesheet's order picks the winner, not the class list's.
