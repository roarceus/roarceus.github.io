# Style conventions

- Chromium skips a page transition whose opt-in is only in an external stylesheet (into `/plain/`), so
  the opt-in is a hashed inline style (ADR 0010).
- An opacity fade running on `/` as a page transition captures it stalled CI's WebKit (#208): in-page
  fades need the islands' `data-motion` (set on hydration), so the first paint never animates.
- Use `max-w-reading` (41em) for text columns, not Tailwind's `max-w-prose`: that is 65ch, and `ch` changes
  with the font, so the column resized at the swap (CI's Linux fonts caught it).
- A `--color-<name>` in the Tailwind theme must not share its name with a `--text-<name>` size: both make
  `text-<name>`, and the color wins. `--color-chip` took the chips' 10.5px type that way (PR #318), so `--chip` and
  `--card` aren't in the theme yet; whoever uses them picks other names.
