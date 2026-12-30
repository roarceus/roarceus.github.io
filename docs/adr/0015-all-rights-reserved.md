# 0015. All rights reserved, and no contributions

- **Status:** accepted
- **Date:** 2026-12-30
- **Deciders:** Sohan Patil

## Context

Since Stage 0 the code was under the MIT license and only the content (text, images, resume) was all rights reserved. MIT
lets anyone copy the site, change it, and publish it as their own. This is my portfolio, and I don't want that. I
don't want contributions either: it's my own work that it shows.

## Decision

- **No license.** `LICENSE` is gone, `package.json` says `UNLICENSED` (npm's word for "no permission given"), and the README
  says all rights reserved, for the code and the content alike.
- **No contributions.** `CONTRIBUTING.md` says so and points to the contact form and `SECURITY.md`.
- The repo stays public: visitors can read the code, and GitHub Pages serves the site from it.

## Alternatives considered

- **Keep MIT for the code:** friendlier to other developers, but it allows exactly what I don't want.
- **A source-available license** (such as PolyForm Strict): says more precisely what is allowed, but nobody needs any use
  allowed here, and without a license nothing is.
- **A private repo:** hides the code, which is part of what the portfolio shows, and Pages from a private repo needs a
  paid plan.

## Consequences

- Versions up to this change were published under MIT, and that can't be taken back: whoever got a copy of one may still use
  that copy under MIT. The old tags and commits keep their `LICENSE` file.
- GitHub's terms still let its users view and fork a public repo on GitHub. A fork gives no right to use it elsewhere.
- What we use from others keeps its own license: the npm packages, and the fonts (OFL).
- OpenSSF Scorecard's `License` check fails from now on, which lowers the badge's score a little. Expected.
