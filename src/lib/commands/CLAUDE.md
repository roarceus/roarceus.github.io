# Command conventions

- Pods (#259): only a result with `leave` (`exit`, so Esc) or a run with `{ leave: true }` (the
  crumbs' and the header Contact's `data-leave` (SiteNav), the ConfigMap's skill chips) leaves a pod; `nextPod` keeps it for anything
  else.
- Tab (#275 to #277): a flag already on the line is never offered again (`run.ts` `candidates`);
  a pod's configmaps, secrets, and services live in `commands/pod-objects.ts`, and outside a pod `run.ts`
  routes them to the interior chunk, which answers NotFound with an exec hint. `get secrets` is no
  longer an egg (#281), so eggs can't be reached by a `?run=` link (only typed).
- **Interior:** `InteriorView`s are built in the lazy chunk, not the island; 768 wide is the phone layout.
