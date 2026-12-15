# Component conventions

- **Accessibility (#264):** `$reducedMotion` is the system setting or the scene's Pause motion button
  (`$motionPaused`). `RunLink` moves focus to its box only after a keyboard press
  (`:focus-visible`; `event.detail` 0 works for buttons, but not for links in Firefox). At 400% zoom a 320px wide page counts as landscape.
- **Lazy UI:** no `React.lazy` for what a test or visitor waits on: Suspense shows a loaded chunk on a
  timer that WebKit delays on a busy page (#197). Load into a store, as `DetailPanel`'s contact form does.
- **Pager:** a view opened from the terminal is a store update, so passive effects run after paint;
  anything that sets what the first paint shows (`usePager`'s measure) is a layout effect (#196).
