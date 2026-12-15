# 0013. The site moves to sohanpatil.dev

- **Status:** accepted
- **Date:** 2026-12-15
- **Deciders:** Sohan Patil

## Context

The site went live at `roarceus.github.io`, which names my GitHub account, not me. I bought
`sohanpatil.dev` on 2026-12-14 (Namecheap). Stage 7 audits accessibility, performance, and search, and
sets up Search Console and an uptime monitor, so the address should be final before those run (#282).
Hosting stays on GitHub Pages (SPEC §2): `gh-pages` serves production at its root and PR previews under
`pr-preview/`.

## Decision

- **`https://sohanpatil.dev` is the site's address.** `site.url` in `src/config/site.ts` is the source;
  `astro.config.mjs` reads it. `public/CNAME` and the workflows hold copies, since GitHub Pages and YAML
  can't import it. `tests/static/site-address.test.ts` fails when one of those differs, or when a live file
  still names the old address.
- **The bare domain, not `www`.** `www` is a CNAME to `roarceus.github.io`, and GitHub redirects it.
- **Old links keep working.** GitHub redirects `roarceus.github.io` to the custom domain, path and query
  included, so this isn't a breaking change.
- **The repo keeps its name, `roarceus.github.io`.** GitHub serves that address only from a repo with that
  name, so renaming it would break the redirect. The package name and repo links stay too.
- **The domain is verified in my GitHub account,** so nobody else can claim it for their own Pages site.
- **DNS stays at Namecheap,** with GitHub's A and AAAA records. The domain's email forwarding stays.

## Alternatives considered

- **Keep `roarceus.github.io`:** free and working, but it isn't my name, and moving later costs more: search
  results, share cards, and monitors would all point at the old address.
- **`www.sohanpatil.dev` as the main address:** survives a change of GitHub's IP addresses without a DNS
  edit, but it is longer to read and type on a resume.
- **Rename the repo:** breaks every old link, for a name only visitors to GitHub see.
- **Move to another host with the domain:** headers and path rewrites would be nice, but it replaces a
  deploy, preview, and rollback flow that works.

## Consequences

- Merging this changes nothing for visitors: production moves with the next release, so 0.8.0 goes out
  right after the merge. In between, v0.7.0 is served on the new domain, where its canonical links name the
  old address and GoatCounter counts nothing (it counts only on `site.url`'s origin).
- Between setting the custom domain and GitHub issuing the certificate, both addresses are down: the old one
  redirects, and the new one has no certificate yet. GitHub allows up to 24 hours for it, so I do it at a
  quiet time and remove the custom domain if the certificate doesn't come.
- Badges, cluster explored, and the `?count=off` opt-out stay behind: browsers keep storage per address.
- While v0.7.0 or older is on the new domain, the contact form without JavaScript sends the message, but its
  thank-you page is on the old address, which that page's CSP may block.
- `.dev` is HTTPS only in browsers, so the site is unreachable whenever its certificate isn't valid. GitHub
  renews it as long as the DNS records stay right.
- The domain can expire. Renewal is at Namecheap, and [the runbook](../runbooks/custom-domain.md) covers
  the records, the checks, and going back.
- A rollback to a release without `public/CNAME` keeps the domain: the deploy action leaves the `CNAME` on
  `gh-pages` alone.
- My other Pages sites move too: `roarceus.github.io/portfolio/` redirects to `/portfolio/` here. That site
  answers 404 today, so my first website's update links its repo instead (Stage 7, Task 7 covers the rest).
- Share cards print the address, so all of them were rendered again.
