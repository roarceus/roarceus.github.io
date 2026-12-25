# The bay design

_Written and approved 2026-12-22, from a mock I sailed around in, with the plan, the bottle's text, and the limits._

Part of [Stage 8](stage-8-design.md), between Tasks 10 and 11: issues #339, #340, and #341.

## 1. Intent

The sea looks endless, but the ship stops at a line nobody can see. The harbor should sit in a place with edges you
understand, that's worth sailing around: land you can reach, things to find, and animals that make it feel alive.

**Anti-goals:** anything a visitor has to find or do; making the harbor slower to show; scores or missions (Stage 10);
the Docker whale, so ours is a gray humpback with nothing on its back.

## 2. The reference

The approved mock is code in the real scene, saved as [`bay-mock.patch`](../concepts/bay-mock.patch). To sail it, on
`c7a625d3`: `git apply docs/concepts/bay-mock.patch`, `pnpm build`, and open the page with `?lighthouse=brick`. Its
shapes, sizes, and timings are the numbers to match. Its code is a picture to match, not code to paste.

## 3. What there is

| Thing        | How it behaves                                                                                                                    |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| The bay      | Beaches, cliffs, pines, and hills all around the harbor. Low sun at its one opening, behind the harbor on the left                |
| Edges        | The ship slides along every shore. Rocks, the cave's stones, the wreck, the bottle, and the fishing boat are solid                |
| Buoys        | Lit lanes to the opening. The ship pushes them aside; they bob and swing back                                                     |
| To find      | A sea cave that glows, a shipwreck, a camp with a fire, and a message in a bottle                                                 |
| Whale        | The water swells, it surfaces, blows, and swims with its whole body, then dives with its tail up. Now and then, where it has room |
| Seals        | Lie on rocks. When the ship comes near they slide in head first, look at it from the water, and climb out later, facing forward   |
| Dolphins     | One to three visit while you sail, at random every 1 to 3 minutes, for about 10 s, boosting or not                                |
| Fishing boat | Sails its round with a lantern and steers around you                                                                              |
| Water        | Ripples, splashes, droplets, foam, and mist, shared by everything above                                                           |
| Camera       | Comes closer and higher where land would be in its way                                                                            |
| Lighthouse   | Brick red and white. The blue got lost against the sea                                                                            |

## 4. Past the last buoys

The ship is `kubectl`, so sailing out of the bay means losing the cluster.

1. **Warning.** An orange card: `Losing connection to sohan-cluster`, a 10 second countdown, and `Turn back toward the
lighthouse`. Fog closes in, the sea gets rougher, the ship's lights flicker (under three times a second), and the
   harbor's names fade.
2. **Turning back** stops the countdown as soon as the ship gets closer to home: `Signal coming back, keep going`,
   then `Connection to sohan-cluster restored`.
   The sun sets with the countdown, and comes up again on the way back.
3. **At zero** the whole page goes black and shows what kubectl prints:
   `Unable to connect to the server: net/http: TLS handshake timeout`. The header, the cards, and the buttons stay away
   until the ship is back.
4. **The way home.** Four times in five the lighthouse's beam finds the ship, back at the opening and facing home. One
   time in five a whale rises under it and carries it there.

**During the whale's ride the ship isn't yours.** In the mock you could take the helm and boost the whale. So from the
moment it goes dark until the whale has let go:

- `Take the helm` is off, and a click on the ship does nothing. Keys, the pointer, and `Boost` do nothing, held ones
  included: a key held through the ride only works again once it's pressed anew.
- When the whale is gone, the helm comes back by itself to whoever had it.
- Commands and buttons still answer at once. If one selects something, the ship sails there after the whale lets go.
- Esc skips to the end. Nobody has to sit through it.

**Reduced or paused motion:** the warning, the error, and `Reconnected to sohan-cluster` still come, with a cut in
between. No fog, flicker, beam, or ride. `Pause motion` during an ending skips to its end.

## 5. The message in the bottle

Close to the bottle, `Read` floats over it, as `Dock` does over a pier, with the same key, E. A click or tap on the
bottle works from anywhere, and it's in the keyboard list, so nobody has to sail to it. It opens a small sheet of paper with
`Write back`, which opens the contact form, and `Close`. Esc closes it too. On phones it's a window over the bottom.

The text lives in `src/content/bottle.yaml`. My draft, to change as I like:

> **You found the bottle!**
>
> Thanks for visiting, and for sailing all the way out here. There's more to find around the bay, so take your time.
>
> If you'd like to write back, my contact form works like this bottle, only faster.
>
> Sohan

## 6. Approaches

How to load and split it:

1. **Its own chunk, loaded once the harbor shows (chosen).** The harbor appears as fast as today, and the land fades in
   from the haze. If it fails to load, the ship keeps today's edge and nothing breaks.
2. In the scene's own file: simpler, but every visitor waits for about 13 KB more before seeing anything.
3. Only at the helm: the smallest, but the land, the brick lighthouse, and the whale are worth seeing from home too.

**The way home** freezes the page for 363 to 568 ms in the mock, since its search covers the whole bay. Instead the
search stays in the harbor as it is now. Out in the bay the ship first heads for the harbor's rim on a coarse grid made
once, and any search that takes longer than 8 ms goes on in the next frame.

## 7. Rules this changes

- **Red** (Stage 8 design §2.3): it still only means a failing pod among the pods and in every text and light. The
  lighthouse's bands are the one exception, in a dark brick (`#93392f`) far from a failing pod's bright red, which also
  smokes and is named. The connection's warning is orange, since no pod fails.
- **Out of scope** (Stage 8 design §1 and §8): a ship you drive came with #329. This adds the bay. Missions stay in
  Stage 10. Sound comes after the bay, off by default, with its own design.
- **Frames:** the bay's idle motion counts as idle (30 a second). Animals that are up draw at 60.

## 8. What it costs

Measured alone, minified and gzipped, from the mock:

| What                                    | Bytes  | When it loads          |
| --------------------------------------- | ------ | ---------------------- |
| Land, finds, animals, and water effects | 13,340 | After the harbor shows |
| Losing the connection                   | 3,413  | At the helm            |

New limits: `bayBytes` and `signalBytes`, each set to what we measure plus 10%. The scene has 833 bytes left, and it
needs hooks for the bigger sea and sky, so **its limit may go from 187,500 to at most 190,000**. The helm goes from 8,900 to at
most 11,000 for the solid things, the camera, and the way home.

The mock ran at about 145 frames a second on my RTX 4050. A real phone isn't measured. On phones the bay has fewer
trees and droplets, and the low frame rate check still falls back to the flat map.

## 9. Out of scope

Sound, weather, day and night, collecting finds or badges for them, and the bay on the flat map (Task 11 draws the
harbor only; the bottle's text needs 3D).
