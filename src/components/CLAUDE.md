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
- **Pager:** a view opened from the terminal is a store update, so passive effects run after paint;
  anything that sets what the first paint shows (`usePager`'s measure) is a layout effect (#196).
