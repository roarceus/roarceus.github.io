# Runbook: GitHub and account setup

The settings the repo can't hold, done once by hand. If I ever rebuild the repo, I redo these.

1. **Actions, General:** read-only `GITHUB_TOKEN` (each job asks for what it needs), actions pinned to full
   commit SHAs required, and "Allow GitHub Actions to create and approve pull requests" off
   ([ADR 0001](../adr/0001-stack-and-tooling.md)).
2. **Advanced Security:** secret scanning with push protection, Dependabot alerts, and private vulnerability
   reporting on. CodeQL default setup off (`codeql.yml` replaces it).
3. **GitHub App for release-please:** Contents, Pull requests, and Issues read and write, on this repo only,
   with the variable `RELEASE_APP_ID` and the secret `RELEASE_APP_PRIVATE_KEY`
   ([rotating keys](rotating-public-keys.md)).
4. **Rulesets:** `protect-main` (pull requests, squash only, linear history, no force push or deletion, the
   checks `ci-ok` and `validate` required) and `protect-release-tags` (`v*` can't be updated or deleted).
   Exports: [`docs/github/rulesets/`](../github/rulesets/).
5. **Pages:** deploy from the branch `gh-pages`, folder `/ (root)`. The `github-pages` environment allows
   `main` and `gh-pages`.
6. **Renovate:** the GitHub App, on this repo only.
7. **Custom domain:** [its own runbook](custom-domain.md).
8. **Web3Forms** (contact form) and **GoatCounter** (analytics, site code `roarceus`,
   https://roarceus.goatcounter.com): their public keys are in `src/config/site.ts`. To stop counting my own
   visits in a browser, I open https://sohanpatil.dev/?count=off once in it (`?count=on` undoes it).
9. **Repo page:** description, topics, website, and the 1280x640 social image (Settings, General, Social
   preview).
10. **Google Search Console:** a Domain property for `sohanpatil.dev`, verified with a TXT record at
    Namecheap, with `https://sohanpatil.dev/sitemap-index.xml` submitted.
11. **Uptime monitor:** UptimeRobot, an HTTPS monitor on https://sohanpatil.dev/ that emails me.

Items 9 to 11 aren't all done yet: they're launch checks in Stage 7 ([#268](https://github.com/roarceus/roarceus.github.io/issues/268)).
