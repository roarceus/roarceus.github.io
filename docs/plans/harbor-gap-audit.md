# Harbor gap audit

The approved harbor concept (`docs/concepts/harbor-concept.html`, PR #301) against the site at v0.8.2, checked
2026-12-16. Each row names the [plan](stage-8.md)'s task that closes it. "Keep" means the site stays as it is, on
purpose. [ADR 0014](../adr/0014-the-harbor-is-the-design.md) sets the rules. The older
[concept gap audit](concept-gap-audit.md) covers the first concept and stays as a record.

## 1. Colors

`src/styles/tokens.css`. Our token names stay. Contrast is the lowest of the four backgrounds (`--bg`, `--surface-1`,
the chip fill `#12262f`, `--surface-2`).

| Token                   | Today                | Harbor               | Contrast            | Task |
| ----------------------- | -------------------- | -------------------- | ------------------- | ---- |
| `--bg`                  | `#0a0e14`            | `#07131b`            |                     | 1    |
| `--surface-1`           | `#111823`            | `#0d1f28`            |                     | 1    |
| `--surface-2`           | `#162030`            | `#13303c`            |                     | 1    |
| `--border`              | `#243145`            | `#2b4c59`            | decoration          | 1    |
| `--border-strong`       | `#33435c`            | `#5d8290`            | 3.34                | 1    |
| `--border-input`        | `#606c80`            | `#60808c`            | 3.27                | 1    |
| `--text`                | `#e7edf5`            | `#eef5f6`            | 12.55               | 1    |
| `--text-muted`          | `#97a5b8`            | `#a9bfc6`            | 7.23                | 1    |
| `--accent`, `--primary` | `#3d7bff`, `#3870e8` | `#ff8a4c`            | 5.93                | 1    |
| `--primary-hover`       | `#2f6aea`            | `#ff9d68`            | 9.19 with its text  | 1    |
| `--on-accent`           | `#ffffff`            | `#1f0d04`            | 8.05 on `--primary` | 1    |
| `--accent-soft`         | `#8fb3ff`            | `#ffb48f`            | 8.03                | 1    |
| `--status-running`      | `#3fb950`            | `#62d977`            | 7.73                | 1    |
| `--status-pending`      | `#e3a12f`            | `#f2c14b`            | 8.25                | 1    |
| `--status-failed`       | `#f2554b`            | `#ff8078`            | 5.68                | 1    |
| `--status-completed`    | `#9aabc3`            | `#a9c4e6`            | 7.74                | 1    |
| `--cfg`                 | `#2fbf8f`            | `#55d3a8`            | 7.44                | 1    |
| `--sec`                 | `#a594f9`            | `#bbaeff`            | 7.00                | 1    |
| `--gold`                | `#d9b85c`            | `#ebcb6d`            | 8.77                | 1    |
| `--card` (new)          | none                 | `rgb(7 19 27 / 94%)` | from screenshots    | 1    |

Fonts already match (Inter and JetBrains Mono, self-hosted).

## 2. The page at 900px and wider

| Item                       | Site today                                      | Harbor                                                       | Task |
| -------------------------- | ----------------------------------------------- | ------------------------------------------------------------ | ---- |
| Scene                      | A grid cell beside the panel, over the terminal | The whole window; everything else floats on it               | 2    |
| Details                    | Always open, 360px column                       | Folded at first, a 372px card, `Hide` and `Show details`     | 2    |
| Terminal output            | Always 120px                                    | Folded at first, 124px, `Show terminal`                      | 2    |
| Prompt and buttons         | Always visible                                  | Always visible                                               | keep |
| Output-only runs           | Always visible                                  | The concept drops them while folded; ours opens the terminal | 2    |
| Camera                     | Centers in its cell                             | Centers in what the cards leave free                         | 2    |
| Top bar                    | A solid bar: mark, health, version, name, role  | No bar: name, role, tagline, `Open to work`, or crumbs       | 3    |
| `Open to work` and tagline | Only in the plain view                          | Under my name                                                | 3    |
| Crumbs                     | Cluster and namespace, or the pod you're inside | For any selection; ours keep the namespace (#260)            | 3    |
| Buttons                    | Name and command                                | Name only; the three that change things are outlined         | 3    |
| Legend                     | Bottom left of the scene                        | Over the bottom card                                         | 3    |
| Footer line                | Under the panel                                 | None on `/`; privacy moves to the about view                 | 3    |

## 3. Under 900px

| Item                        | Site today                        | Harbor                                            | Task |
| --------------------------- | --------------------------------- | ------------------------------------------------- | ---- |
| Only the cluster, no scroll | Yes                               | Yes                                               | keep |
| Header                      | Top bar, then name over the map   | Name and role, then the three buttons             | 3    |
| Buttons                     | One row                           | One row, the harbor's look                        | 3    |
| Details                     | A window, right half in landscape | The same, as a card; `Close` stays                | 2    |
| Contact                     | Fills the map                     | May cover the header, so the keyboard leaves room | 3    |
| Nodes                       | Two columns                       | Two columns of islands                            | 4    |

## 4. The scene

| Item             | Site today                                  | Harbor                                           | Task |
| ---------------- | ------------------------------------------- | ------------------------------------------------ | ---- |
| Node positions   | 4.2 radius platforms close to the center    | 9.5 and 10.5 radius islands, far apart           | 4    |
| Pod places       | 12 on one level                             | 7 on the ground, 5 above                         | 4    |
| Waiting replicas | One row behind the control plane, 8 shown   | On each island's barge, 8 shown each             | 4    |
| Ground and light | Dark grid, white light                      | Sea, sunset sky, warm low sun, haze              | 5    |
| Nodes            | Hex platforms                               | Islands, cranes, piers, buoys                    | 5    |
| kubelets         | Small cylinders                             | Pier huts with a light                           | 5    |
| Idle drawing     | Stops between heartbeats                    | Always moving; ours caps it at 30 a second       | 5    |
| Pods             | Rounded cubes that shrink and grow          | Containers that cranes carry                     | 6    |
| Crash            | Rocks                                       | Turns red and smokes                             | 6    |
| Selection        | Blue platform, pod bobs                     | Orange edge, container lifts unless one is on it | 6    |
| Control plane    | Four plain shapes                           | Lighthouse, tanks, mast, ring                    | 7    |
| Markers          | Gold cones                                  | Gold flags                                       | 7    |
| `kubectl`        | The bottom edge of the screen               | Your ship, which sails to the selection          | 8    |
| Links            | Dashed lines                                | Strings of lights                                | 8    |
| Packet routes    | Real Kubernetes, per command                | The concept simplifies a few                     | keep |
| Inside a pod     | A hex room with shapes                      | The inside of a container                        | 9    |
| Start            | The boot: pieces rise, the terminal watches | The arrival                                      | 10   |
| Without WebGL    | 2D hex map                                  | The flat harbor                                  | 11   |

## 5. Other pages

| Item                                     | Site today              | Harbor                                  | Task |
| ---------------------------------------- | ----------------------- | --------------------------------------- | ---- |
| Plain view                               | Text                    | The picture on top, the same page under | 12   |
| Projects, updates, privacy, 404, contact | Blue on near black      | Harbor colors through the tokens        | 1    |
| Favicon, share cards, README picture     | Blue hexagon, hex strip | Orange hexagon, the harbor              | 12   |

## 6. What the concept lacks and we keep

Every command and its exact output, `get badges` and `cluster explored`, the real contact form with its checks and
spam trap, `port-forward` links, history and Tab completion, Space to page, deep links with Back and Forward, the
keyboard list of objects, live region messages, `Try 3D again`, the data-load error and Retry, GoatCounter, no-JS,
print, and 44px targets. The concept uses a CDN for three.js and fonts; we don't (CSP `'self'`).

## 7. Documents to change

| Document                                  | What                                                | Task          |
| ----------------------------------------- | --------------------------------------------------- | ------------- |
| ADR 0007, 0002, 0005, 0008, 0012          | Status lines pointing at ADR 0014                   | this PR       |
| SPEC §11                                  | Stage 8's scope                                     | this PR       |
| SPEC §5                                   | Palette, floating cards, trademarks                 | 1, 2          |
| SPEC §4                                   | Layouts per size                                    | 2, 3          |
| SPEC §7, §9                               | The metaphor table; the arrival instead of the boot | 5 to 8, 10    |
| `src/components/cluster/CLAUDE.md`        | Scene gotchas as they change                        | 4 to 11       |
| `.github/CLAUDE.md`, `budgets.json`       | New measurements                                    | each scene PR |
| README, `architecture.md`, `docs/audits/` | The harbor; the new checks                          | 12 to 14      |
