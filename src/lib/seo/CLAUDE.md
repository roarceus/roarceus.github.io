# SEO and share card conventions

- Share cards (#209): `pnpm og` builds `dist-og`, screenshots each card, and deletes it; output is
  byte-stable, so a rerun with no source change leaves no diff. Rerun it after editing a project, an
  update, or the profile, and after `pnpm harbor` wrote a new `src/assets/harbor.webp`; bump `TEMPLATE_VERSION` in `lib/seo/og.ts` when the template changes. Inter's
  glyphs overshoot a 1.1 line height by about 3px, so the e2e allows under half a line of slack.
- Pages pass their card to `BaseLayout` as `card={ogCardPath(kind, slug)}` (#210); `og:image:alt` is
  the page title, plus the site name when the title lacks it.
