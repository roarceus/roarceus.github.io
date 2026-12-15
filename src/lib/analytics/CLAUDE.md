# Analytics conventions

- Privacy (#263): the copy must match what we send, so `privacy.yaml` changes with `lib/analytics/` and the
  contact code. `/` has no footer at any width: its contact form is what links `/privacy/` there.
- GoatCounter (#230): `BaseLayout` renders `PageView.astro` on every page but `/`, whose island sends
  its page view (#231): any `<script type="module">` on `/`, even one with no imports, made phone WebKit
  reveal it without its view transition (8 in 30 runs). Keep `/` free of module scripts.
- Page views load `goatcounter.ts` only; `eventPath` lives in `events.ts`, which `run.ts` loads per run.
  `count` also sends nothing off `site.url`'s origin, so local production builds never count.
- **GoatCounter:** it shows a path of a slash, three dots, and a backtick that our pages never send (checked
  live on 2026-12-15: such a page counts as `/404`). Likely a bot; ignore it.
