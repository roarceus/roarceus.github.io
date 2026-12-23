# Style conventions

- Chromium skips a page transition whose opt-in is only in an external stylesheet (into `/plain/`), so
  the opt-in is a hashed inline style (ADR 0010).
- Tailwind hides `[hidden]` with `!important` in the base layer, so a rule that shows it (print, no JavaScript)
  must be `!important` in that layer too. `tokens.css` is unlayered, so a token set again in a layer loses.
- An opacity fade running on `/` as a page transition captures it stalled CI's WebKit (#208): in-page
  fades need the islands' `data-motion` (set on hydration), so the first paint never animates.
- **Cursors (#338):** a new button needs `data-cursor` with a name from `lib/utils/cursor.ts`, or
  `tests/static/cursors.test.ts` fails. Links and fields get theirs in `cursors.css`; a link that runs a command takes
  `cursorForRun`. Never use Tailwind's `cursor-*`: it brings the browser's back. A waiting button sets `glass`.
- Use `max-w-reading` (41em) for text columns, not Tailwind's `max-w-prose`: that is 65ch, and `ch` changes
  with the font, so the column resized at the swap (CI's Linux fonts caught it).
- A `--color-<name>` in the Tailwind theme must not share its name with a `--text-<name>` size: both make
  `text-<name>`, and the color wins. `--color-chip` took the chips' 10.5px type that way (PR #318), so `--chip` and
  `--card` aren't in the theme yet (`bg-(--chip)`, `bg-(--card)`); whoever adds them picks other names.
