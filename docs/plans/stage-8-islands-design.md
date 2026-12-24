# The islands and the booth design

_Written and approved 2026-12-23, from a mock I clicked through and locked._

Part of [Stage 8](stage-8-design.md). Two tasks, before the animals (#340): 10d, the islands, then 10e, the booth.

## 1. Intent

The islands were small, close together, and looked alike, with only containers on them. They should feel big, stand
apart, leave room for future jobs, and each show what the place was. And the harbor had no person in it: now I stand at a
booth and hand things out.

**Anti-goals:** looking like mingshendu.com; exact symmetry; logos; anything a visitor must find to reach my work; a slower
first picture; any change to `Contact`, `Resume`, or the terminal's commands and their output.

## 2. The reference

The mock is code in the real scene, saved as [`islands-mock.patch`](../concepts/islands-mock.patch). To see it, on
`48fe3311`: `git apply docs/concepts/islands-mock.patch`, `pnpm build`, and open `/?mock=sunset`. Its shapes, places, and
timings are the ones to match. Its code is a picture to match, not code to paste.

## 3. The islands (Task 10d)

- **Home view:** low, behind the lighthouse island, which is all in the picture, with the sunset behind it. Free look
  turns around the lighthouse, and scrolling out goes high enough to see the whole harbor. No new buttons.
  A phone held upright looks at the newest island beside the tower. Home no longer shows every node.
- **Where they stand:** around the lighthouse. The direction is the kind of work: jobs left of the sunset, education right
  of it, `personal` behind the start view. The distance is age, so past places lie far out by the sunset. Every distance,
  gap, and turn is its own: balanced, never mirrored. A new job takes a place by its role and date, never by its name.
- **Size:** live islands are 1.6 times today's (1.4 at first, before the change below), containers, cranes, and barges 1.2 times. An island still holds 12 pods.
- **From above:** a dashed line on the water around each `role` group, with a tag such as `role=work  3 nodes`. It fades
  in with height.
- **Containers** stand on a six-sided quay beside the landmark, two, three, and two, as before Stage 8's bigger islands. In
  a yard at the front, as the first build had them, they blocked the landmarks (changed and approved 2026-12-23). They're
  my projects, and nothing else on an island looks like one.
- **Landmarks** beside the quay. Each is picked in the content, and an island without one gets the harbor office:

  | Island              | Landmark                                                        |
  | ------------------- | --------------------------------------------------------------- |
  | `northeastern`      | A brick hall with a clock tower                                 |
  | `mastercontrol`     | A control tower and a gate, for the app that pauses deployments |
  | `capgemini`         | An imaging lab with a scanner ring and a teal pulse on a screen |
  | `personal`          | A workshop, and a bench with a model of this harbor             |
  | `mumbai`            | An old college with arches and a dome, under palms, dim         |
  | `sparks-foundation` | A shed with one lamp                                            |

- **The rest of each island** is filled, low in front so the landmark stays clear, and tall only behind the containers. A
  path goes from the pier to the landmark, and nothing stands on it:

  | Island              | On the lawn                                                                                                  | Behind the containers             |
  | ------------------- | ------------------------------------------------------------------------------------------------------------ | --------------------------------- |
  | `northeastern`      | A class in the open air (I was a teaching assistant), and a husky                                            | A library                         |
  | `mastercontrol`     | A lane from the gate to the pier, robots that carry parts (my AI agents), and a pause switch (my GitHub App) | A radar and masts                 |
  | `capgemini`         | A garden with a heart-shaped pool (the heart imaging)                                                        | Three tanks (the scans it stored) |
  | `personal`          | A boat still being built, and a campfire                                                                     | A greenhouse and vegetable beds   |
  | `mumbai`            | A cricket ground, and a sundial (my Analog Clock project)                                                    | A tea stall under a tree          |
  | `sparks-foundation` | Rows of seedlings, and a pond with a rowboat                                                                 | A wind pump and pines             |

  At most one small, slow thing moves per island, and it stops with reduced or paused motion. No red, which means failing.

- **Control plane:** no landmark, since the lighthouse is one. It gets a more detailed lamp room and railing.
- **Names on the control plane:** the certificates (`CKA issued`) always show, at every size. A part's name (`etcd`) shows
  when it's pointed at, has the keyboard's focus, or it or the island is selected, since from the low home view the parts'
  names would lie on the islands behind. On `main`, desks always show both. This differs from the mock, which hides both
  until the island or a part is selected.
- **A selected island's outline** follows the edge of its grass, not a hexagon.
- **Arrival:** unchanged but for its end. The ship waits by the lighthouse, pointing at the sunset, and the camera goes out
  of the doors and then up and back in one line, hardly turning.

## 4. The booth (Task 10e)

A wooden deck beside `personal`'s pier, with a striped awning, lights, and the sign `svc/sohan`: a Service is how you
reach something. The ship docks next to it. It's an addition, and nothing is only there.

**Me:** short black hair swept up, black rectangular glasses, no beard, an open teal shirt with leaves over a white tee,
shorts, a watch, and an iced coffee. I wave now and then. The photo it's drawn from never goes in the repo.

**Getting there:** a click anywhere on the stall, a `Say hi!` bubble over it from afar, the keyboard's object list, and
`kubectl describe svc sohan`. The camera comes down to the counter, and `personal` is selected, so the ship sails there.

**What I hand out,** from painted planks on a signpost, or from the counter itself:

| Thing on the counter | Plank             | What it does                                                  |
| -------------------- | ----------------- | ------------------------------------------------------------- |
| Postcard             | `Send a postcard` | A contact form laid out as a postcard                         |
| Rolled chart         | `Short resume`    | My route in a few stops, and `Full resume (PDF)` in a new tab |
| Laptop               | `GitHub`          | A new tab                                                     |
| Badge                | `LinkedIn`        | A new tab                                                     |
| Notice board         | `What I'm up to`  | What I'm doing now                                            |
|                      | `Leave the booth` | Up to the island, where the ship is                           |

- **The postcard** checks, sends, and reports through the same code as today's form, with the same privacy notice and spam
  trap. It says on the card whether it was sent. A failed send keeps every word.
- **The short resume** is made from the experience, education, skills, and certifications in `src/content/`, so it can't
  disagree with the rest of the site. What each stop says is chosen there.
- **My words** (the hello, the board) live in `src/content/booth.yaml`. The mock's are placeholders until I write mine.
- **Leaving:** `Leave the booth` stays at `personal`. Taking the helm, stepping inside, a command that opens the details,
  Esc, and turning a phone all end it, and the camera and its limits go back to what comes next.
- **At the booth** the details and the terminal fold, the other labels hide, and a click past the booth does nothing.
- **Accessibility:** focus goes to the card and back to what opened it, every plank is 44px, its text passes AA on its
  paint, and it doesn't rely on color. With reduced or paused motion the camera cuts and I don't wave.
- **On phones** the planks are two columns under the bubble. `Pause motion` moves to the top of the scene meanwhile, since
  the planks cover its corner.

## 5. A bug the mock found

A small thing (a control plane part or a flag) picks within 24px of where it's drawn. `onScreen` in `pick.ts` doesn't ask
whether it's behind the camera, where a point projects mirrored, so its box covers the page. With an island selected,
974 of 1,000 points picked the apiserver. The islands now stand all around the lighthouse, so this would hit every one.
Task 10d fixes it: nothing behind the camera picks, and a small thing picks only over its own island.
The same code is on `main`, but none of its six island views reach it (checked 2026-12-23 with a grid of clicks).

## 6. Approaches

**Where the islands go:** all around the lighthouse (chosen); in front of it as today, only bigger, which stays crowded;
scattered with a sea chart, which looked like someone else's site.

**Where I stand:** on `personal` (chosen); on an island of my own, which would look like a node that isn't one.

**How it loads:** the places, sizes, and camera are in the scene. The landmarks and group lines load after the first picture
and fade in, as the bay does. The booth is a third file, loaded after those, and its cards only when opened. If one fails to
load, the harbor works without it. Putting all of it in the scene's file is simpler, but everyone would wait for it.

## 7. Rules this changes

[ADR 0014](../adr/0014-the-harbor-is-the-design.md) gets rules 15 and 16, and rule 11 (the more recent job in front, left
to right) gives way to 15. The flat map (#313) keeps its own spots until its task, which takes the new order from here.

## 8. What it costs

Measured on the mock, in Chromium at 1280x800:

| What                  | Mock                        | Limit today    | Proposed                            |
| --------------------- | --------------------------- | -------------- | ----------------------------------- |
| Scene file, all of it | 200,749 bytes               | 188,545        | At most 190,000, as agreed          |
| Landmarks, booth      | In the scene's file         | None           | `landmarkBytes`, `boothBytes`: +10% |
| Home                  | 118 calls, 76,164 triangles | 140 and 80,000 | No change                           |
| From above, or a lift | 166 calls, 93,157 triangles | None           | 175 and 98,000                      |

These calls and triangles are from before the booth. At the counter, with it, the mock draws 51 calls and 66,000
triangles. If the scene can't stay under 190,000 without the landmarks and the booth, I'm asked first.

Filling the islands took the landmarks' file to 9,415 bytes, with a limit of 9,700 agreed first. As built, home draws 118
calls and 77,740 triangles, and from as far out as it goes 167 and 97,837.

## 9. Not tested in the mock

Any browser but Chromium, real phones, widths other than 390 and 1280 (and 1920 for the booth), the keyboard, reduced
motion, and `personal`'s barge coming up beside the deck. Known: from above, the two past islands sit under the header, and
the sun's glare on the sea looks like a checkerboard. Both are Task 10d's to fix.

## 10. Out of scope

Different shapes or heights of islands, a buoy for a future job, a click on a group's tag, the booth on the flat map or in
the plain view, sound, and talking to me beyond the cards.

## 11. The two issues

Both in the milestone `Stage 8: UI refresh`, labeled `type: feat` and `area: cluster`.

### #343 `Stage 8: bigger islands around the lighthouse, each with its landmark`

- [ ] Home shows the whole lighthouse island in front of the sunset, at 320 to 2560 wide and on phones both ways up.
- [ ] Islands stand by role and age from the content. Adding a job in a test needs no change to a place, and none overlap.
- [ ] No pier, barge, deck, or ship's trip touches another island or the shore, from every earlier port.
- [ ] Each island shows its landmark, picked in the content, and one without gets the harbor office.
- [ ] From above, each role group has its dashed line and tag, and neither lies under the header.
- [ ] The certificates' names always show and cover no island's name. A part's name shows on hover, focus, or selection.
- [ ] The selected island's outline follows its grass, and containers on a crane stay in line with their yard.
- [ ] Every point of an island picks that island or what stands on it, never something behind the camera.
- [ ] The arrival ends in one steady move, and nothing on an island moves with reduced or paused motion.
- [ ] The scene stays at or under 190,000 bytes, and the drawing limits of design §8 hold.

**Test approach:** unit tests for the places, trips, and picking (a failing test for the bug first); 3D e2e at desk and phone
sizes; pictures beside the mock; frame times against `main`.

### #344 `Stage 8: a booth on personal, where I hand things out`

- [ ] A click on the stall, the object list, and `kubectl describe svc sohan` each open the booth, and the ship sails there.
- [ ] The postcard sends through the existing contact code, says what happened, and keeps the text after a failure.
- [ ] The short resume comes from the content, and GitHub, LinkedIn, and the PDF open in new tabs.
- [ ] `Leave the booth` stays at `personal`. Every other way out ends the booth too, with the camera where it belongs.
- [ ] No card covers another, and `Pause motion` can be reached at the booth on phones.
- [ ] It all works by keyboard, passes axe, and cuts with reduced motion.
- [ ] `Contact`, `Resume`, and existing commands give what they gave before.
- [ ] It loads after the harbor shows, and the harbor works without it.

**Test approach:** unit tests for the content schema and the resume's stops; component tests for each card; e2e for every way
in and out at desk and phone sizes, with the contact endpoint stubbed as in the existing form's tests.
