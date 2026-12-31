# Content guide

All portfolio content lives in `src/content/` as YAML and Markdown, validated by Zod schemas in
`src/lib/content/schemas/collections.ts` and registered in `src/content.config.ts`. Both the plain view and
the cluster view render from the same data, so updating content never means touching components. An invalid
entry fails the build, and the error names the file and field. Cross-entry rules (one profile, kebab-case
ids, every project `node` declared by an experience or education entry, or `personal`, featured projects have a
description) are checked whenever a page loads content (`src/lib/content/integrity.ts`).

| Collection       | Where                                   | What it holds                                                                                                     |
| ---------------- | --------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `profile`        | `profile/profile.md`                    | Name, title, location, tagline, links, resume path, open-to-work; body = about                                    |
| `experience`     | `experience/<slug>.yaml`                | Org, role, type (work/education/teaching), dates, highlights, tech, node                                          |
| `education`      | `education/<slug>.yaml`                 | School, degree, field, dates, highlights, optional node                                                           |
| `projects`       | `projects/<slug>.md`                    | Name, tagline, status (running/completed/pending), node, tech, links; body = description                          |
| `skills`         | `skills.yaml` (list, each with an `id`) | Categories and items with optional levels (1–5)                                                                   |
| `certifications` | `certifications.yaml`                   | Name, issuer, status (issued/in-progress), date (required once issued), URL                                       |
| `achievements`   | `achievements.yaml`                     | Title, org, date, description, link                                                                               |
| `booth`          | `booth.yaml`                            | My words at the booth in the 3D harbor: hello, notice board, short resume's first stop and skills                 |
| `bottle`         | `bottle.yaml`                           | My message in the bottle in the 3D bay: title, paragraphs, and how it's signed                                    |
| `intro`          | `intro.yaml`                            | The arrival card's welcome, and the name and the line each island gets when the camera passes it                  |
| `updates`        | `updates/<slug>.md`                     | Title, date, tags, summary, draft; body = post                                                                    |
| `privacy`        | `privacy.yaml`                          | The `/privacy/` page: title, description, intro, sections (heading, body), contact line; `backticks` show as code |

Dates are `YYYY-MM` (`end` may be `present`); update dates are `YYYY-MM-DD`. Links must be `https:`
(or `mailto:`). The file name (or `id`) is the slug and must be lowercase kebab-case.

Change `privacy.yaml` in the same PR as anything it describes: what we count (`src/lib/analytics/`), where
contact messages go, what the browser stores, or the host. Check GoatCounter's and Web3Forms' own privacy
pages when you do.

## Writing rules

- Facts only. If you don't know a date, link, or number, write `TODO(sohan)` (text fields) and list it in
  [`content-review.md`](content-review.md); never guess.
- Prose fields (summaries, descriptions, update bodies) are short, first person, and concrete: what you
  built, with what, and the result. Put numbers in a highlight's `metric` (`~40% faster`).
- Write like a person, not a model. No em dashes, en dashes, middle dots, curly quotes, ellipsis or arrow
  characters (`tests/static/content-style.test.ts` fails CI on them); use commas, periods, and plain
  hyphens. Skip filler ("passionate about", "leveraging", tidy three-part slogans). Say the specific thing.
- Internal employer tool names stay private: describe the tool instead (e.g. "Deployment gating bot").
- YAML: quote a value that contains `: ` (`tagline: "This site: …"`). Unquoted `2025-06` stays a string;
  unquoted `2025-06-26` in update front matter becomes a date (both are what the schemas expect).
- Links between pages in Markdown are relative (`../../projects/asktrace/` from an update), so they work
  under PR preview paths. External links must be `https://`.
- A project's `order` sets its position everywhere; `featured: true` puts it in the highlights (needs a
  body). `node` is the org it was built at (`capgemini`, `mastercontrol`, `northeastern`, `mumbai`,
  `sparks-foundation`), or `personal` for side projects like this site. Leave it out only for a
  `pending` project, which then waits as a Pending pod.
- A role's `order` sets its place in the plain view, the details, and `kubectl get experience`, whatever its
  dates are. Each role has a number of its own. The islands and `kubectl get nodes` go by date.
- `landmark` (optional, experience and education) is what stands on the org's island in 3D: `campus`, `gate` (a control
  tower and its gate), `lab`, `workshop`, `college`, `shed`, or `office`, which it gets without one. When an org has several
  entries, the newest one with a landmark decides. A new one is drawn in `scene3d/landmarks.ts`, gets what
  stands around it in `scene3d/grounds.ts`, and is named in `src/lib/content/landmarks.ts`.
- `booth.yaml` has my words at the booth on `personal` (#344): the hello, the notice board, the first stop of the short resume,
  and the skills on it. `{location}`, `{studying}`, and `{certified}` are filled from the profile and
  `certifications.yaml`, and a line whose blank stays empty isn't shown. `openToWork: true` shows a line only while the profile says so.
- `bottle.yaml` has the message in the bottle in the bay (#341). Keep it short: at 320px and on a phone held sideways all of it and its
  buttons fit without scrolling (`signal.spec.ts` checks).
- `intro.yaml` has the arrival card's words and one name and line per island (#362). The build fails when an island on the map has none,
  or a line has no island. Keep a line under about 45 characters: it stays on one line on a phone.
- `booth` (optional, experience and education) puts that role or school on the short resume: what the stop says, and up to a few
  points. The place and the dates come from the entry itself.

How to add an update, a project, or a role, step by step:
[`docs/runbooks/adding-content.md`](runbooks/adding-content.md).
