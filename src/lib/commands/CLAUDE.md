# Command conventions

- Pods (#259): only a result with `leave` (`exit`, so Esc) or a run with `{ leave: true }` (the
  crumbs' and the header Contact's `data-leave` (SiteNav), the ConfigMap's skill chips) leaves a pod, or one that shows something
  else in the harbor (#366: a `detail`, or a table with a skill `filter`); `nextPod` keeps it for anything else.
- Tab (#275 to #277): a flag already on the line is never offered again (`complete.ts` `candidates`);
  a pod's configmaps, secrets, and services live in `commands/pod-objects.ts`, and outside a pod `run.ts`
  routes them to the interior chunk, which answers NotFound with an exec hint. `get secrets` is no
  longer an egg (#281), so eggs can't be reached by a `?run=` link (only typed).
- **Interior:** `InteriorView`s are built in the lazy chunk, not the island; 768 wide is the phone layout.
- **Suggestions (#361):** `complete.ts`, `suggest.ts`, and `next-steps.ts` are only in the terminal's lazy chunk: importing one from
  `run.ts`, the registry, or a component that starts with the page puts it back into startup. None may import a value from `src/config`
  either, since that's one chunk on every page (it added 247 bytes to `/plain/`): the buttons come in as an argument. `instead` answers a word that matches nothing, and has to stay out of a line that runs: a new short
  name goes in its test. A new command needs a row with a plain
  name in `suggest.ts`, which a test checks. A word is suggested from any letters in it, but Tab goes on only from its first ones.
