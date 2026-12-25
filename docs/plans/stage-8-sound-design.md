# The sound design

_Written 2026-12-24, and approved the same day after nine rounds of listening (#350)._

Part of [Stage 8](stage-8-design.md), after the bay (Task 10c) and before Task 11. The task is 10f in
[the plan](stage-8.md), and the issue's text is in §12.

## 1. Intent

The harbor moves, but it's silent. Sound should make it feel alive for people who already explore it, and only when they
ask for it. The page stays silent for everyone else, a recruiter above all.

**Anti-goals:** sound nobody asked for; anything told by sound alone; anything that tires you after a few minutes; a
slower start; sounds for typing, buttons, or commands, which would make the tool feel like a toy.

## 2. The reference

The approved sounds are in [`harbor-sounds.html`](../concepts/harbor-sounds.html): open it in a browser and press play. Its
notes, tones, timings, and levels are the numbers to match. Its code is a sketch to match, not code to paste. Where it has
several versions, §3 says which one is meant.

## 3. What you hear

Everything is made in code with the browser's Web Audio. The music is ours too, so there are no files and no licenses.

| Sound      | Version in the reference | When                                                                                                                          |
| ---------- | ------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| Sea, wind  |                          | Always, very low                                                                                                              |
| Music      | Night shift              | Always, except from the moment the connection is lost until the rescue's own music has ended                                  |
| Wings      | Three slow, light flaps  | A gull that carries a heartbeat flies off, but only one every 20 to 45 seconds. Its call was creepy, so it has none           |
| Crane      | Magnet                   | A crane lifts or lands a container: the hum starts, the box clacks on, it hangs, the crane lets go. In step with the lift     |
| Engine     | Old diesel, quieter      | At the helm. It follows the ship's speed, and surges with `Boost`                                                             |
| Horn       | Open and friendly        | One long blast when you take the helm, a short one when you press `Dock`. Never with `Boost`, which people press all the time |
| Hull       | Container thud           | The ship meets the tires after `Dock`                                                                                         |
| Whale      | Puff and a squeak        | It comes up                                                                                                                   |
| Seals      | First bark, softened     | They slide off their rock because the ship is near                                                                            |
| Dolphins   |                          | They come to the ship                                                                                                         |
| Bottle     |                          | Its message opens                                                                                                             |
| Badge      |                          | A badge unlocks                                                                                                               |
| Storm      |                          | Rises with the countdown past the buoys, and sinks when the ship turns back                                                   |
| Silence    |                          | The page is black                                                                                                             |
| Lighthouse |                          | The beam finds the ship: a few warm notes                                                                                     |
| Whale ride |                          | The calf's call in the dark, then a tune that rises                                                                           |

Two places change how all of it sounds:

- **Inside a container** the harbor and the music are muffled, as through steel walls.
- **At my booth** the music comes from a small radio on the counter.

The ride's tune lasts 15 seconds and the ride 9.5, so the tune plays out over the harbor before the music comes back. Esc, which skips
the ride, fades the tune out too.

**Levels** are fixed in code: the harbor at 35 and the music at 90 on the reference's sliders. The storm, the two rescue
sounds, and the badge play at full level, as I heard them. At those levels the wings are
the softest thing you can still hear over the music.

**No pile-ups:** at most two cranes sound at once, however many lifts `scale`, `chaos start`, or Self-heal cause. No sound
starts again while it still plays. A limiter keeps the sum from clipping.

## 4. The switch

- **Where:** in the row at the bottom right, after `Pause motion`. A speaker icon, crossed out while off, 44px to hit,
  in the style of its neighbors. Its name is `Sound`, with `aria-pressed`, and it has a tooltip.
- **One switch for everything.** No slider, and none for the music alone: the row is full on phones.
- **Off by default,** for everyone, at every size.
- **Remembered** in this browser (`roarceus.sound.v1`, in try/catch). Without storage it lasts for the visit.
- **Coming back with it on:** browsers allow no sound before a click or a key. So the switch says on, and the sound fades in
  with the first click or key anywhere on the page.
- **If the sound can't load or start,** the switch goes back to off, and a status line says `Sound isn't available right now`.
  What's remembered stays. A browser without Web Audio gets no switch.
- **On the flat map** there's no switch and no sound, since nothing moves there. If 3D falls back to it, the sound stops.
- **On phones** it's the same. While the details cover that corner it hides, as `Pause motion` does.

## 5. Motion, tabs, and phones

- **`Pause motion` and reduced motion don't mute.** Sound has its own switch, and less motion isn't a wish for silence. The
  sea, wind, music, booth, bottle, and badge go on. What no longer moves makes no sound: no wings, crane, or animals.
  A countdown still has its storm, and `Reconnected` still has the lighthouse's notes.
- **A hidden tab** fades out in under a second and then stops the audio altogether, so it costs nothing. It fades in again when
  you're back. A page left for another one stops too.
- **iPhones** may mute it with the ring switch. That's the phone's choice, and we leave it.

## 6. Nothing by sound alone

Each sound goes with something the page already shows or says: the lift, the countdown card, the badge line in the terminal, the
bottle's paper. No text tells anyone to listen. The live regions stay as they are, and a screen reader user who turns the
sound on can turn it off with the same button (WCAG 1.4.2).

## 7. Approaches

How to make the sounds:

1. **In code (chosen).** About 6 KB, nothing to license, no change to the CSP, and the engine and the storm can follow the ship.
   The risk was that it sounds fake, so I listened to each one first.
2. Recordings: the most real, but an estimated 100 to 300 KB, credits to keep, and an engine that can't follow the speed well.
3. Both, with recordings for the animals only: not needed, since I kept the ones made in code.

How the scene and the sound talk:

1. **The scene says how things are, and the sound works out what changed (chosen).** One small call, and all rules sit in one pure file that's easy to test.
2. A call at every event: about a dozen hooks in a scene file with 300 bytes left, and easy to forget when leaving midway.

## 8. How it's built

- `src/lib/scene/sound.ts`: the rules, pure and without Web Audio. From the last state and this one it gives what starts, what
  stops, and the levels. The state: at the helm, speed, boost, docking, lifts, gulls, animals up, connection phase, room, booth,
  note, badges, motion off, hidden.
- `scene3d/sound.ts` with `sound-kit.ts` (instruments) and `sound-music.ts`: Web Audio. **A lazy chunk that only turning the
  sound on loads.** For whoever had it on, it loads after the harbor shows.
- `scene3d/SoundButton.tsx`: the switch, and the stored choice beside it.
- **The audio starts in the click itself,** before the chunk has loaded, or Safari keeps it silent.
- **No new store.** An atom outside the startup code costs startup 180 bytes (`src/components/cluster/CLAUDE.md`), so the
  choice lives in the scene's state.
- **Crane:** its parts are timed from the lift's own times (`LIFT_MS`: 1.76, 1.75, and 2.96 seconds), not as one fixed clip.
- **Leaving midway** (a command, Esc, `Pause motion`, a turned phone, a lost graphics context, a rebuilt scene) ends what
  plays with a short fade. No sound outlives what made it, except a tail under a second, and the tune of a ride that
  ended by itself.

Changed while building:

- **The sound asks the scene** 20 times a second, instead of the scene telling it once a frame. With motion off the scene draws
  nothing for minutes, and the booth, the bottle, and a badge must still be heard.
- `sound-harbor.ts` holds the harbor's sounds, beside the instruments and the music.
- **Measured** without a speaker against the reference: how loud each sound is over 0.4 s is within 1 dB, nearly always. Echo and
  noise are random, so single peaks differ by up to 2 dB between two runs, as they do in the reference.

## 9. What it costs

| What              | Now     | Limit now | I ask for                                                   |
| ----------------- | ------- | --------- | ----------------------------------------------------------- |
| Sound's own chunk | none    | none      | A new limit, `soundBytes`: measured plus 10%, at most 7,500 |
| 3D scene          | 191,091 | 191,400   | Up to 192,500, for the switch and the one call a frame      |
| Startup           | 110,444 | 110,628   | No change                                                   |
| Helm              | 11,827  | 12,000    | No change                                                   |

The reference's sound code, with every version still in it, is 6,901 bytes minified and gzipped. The chosen ones alone should
be less, but the rules come on top. The scene's need is an estimate: 500 to 1,000 bytes.
Measured in the end: 7,013 for the sound and 192,000 for the scene, so the limits are the most agreed.

No new dependency, address, or CSP change. Someone who never turns it on downloads only the switch.

## 10. Rules this changes

- **SPEC §11:** optional sound leaves Stage 11. §4 gets the switch, §5 the rules of §5 and §6 here, §7 the sounds.
- **ADR 0014** gets a rule 17: the harbor has sound, off by default, made in code. ADR 0002's point 5 had it for later.
- **Stage 8 design §8** no longer lists sounds as out of scope.
- **The privacy page** says what stays in the browser, so it needs one more line. My draft: `Whether you turned the sound on
stays in this browser too.`

## 11. Out of scope

A volume slider, a switch for the music alone, sound on the flat map and the plain view, sounds that come from left or right as
the camera turns, a key to sound the horn, sounds for commands or buttons, and recordings.

**Not testable here:** how it sounds on a real phone, in Safari, and over a screen reader's voice. Automated tests check what
should play, never how it sounds. I listen on the preview before it's merged.

## 12. The issue

### `Stage 8: sound in the harbor, off by default`

Labels `type: feat`, `area: cluster`; milestone `Stage 8: UI refresh`.

> The harbor gets sound for whoever turns it on: the sea, a quiet lo-fi beat, the ship's horn and engine, the cranes, and the
> animals. Losing the connection fades to silence, and each rescue has its own music.
>
> The design is `docs/plans/stage-8-sound-design.md`, the sounds are in `docs/concepts/harbor-sounds.html`, and the steps are
> Task 10f in `docs/plans/stage-8.md`.
>
> **Acceptance criteria**
>
> - [ ] Nothing sounds, and no sound code loads, until a visitor turns it on.
> - [ ] The switch works by mouse, touch, and keyboard, says whether it's on, and is 44px at every width from 320 to 2560.
> - [ ] The choice is remembered in this browser. On the next visit the sound starts with the first click or key, never before.
> - [ ] Every sound of design §3 plays when it should, and at most two cranes sound at once.
> - [ ] Inside a container all of it is muffled, and at the booth the music comes from the radio.
> - [ ] A hidden tab is silent, and so are the flat map and the page after 3D falls back.
> - [ ] `Pause motion` and reduced motion silence what no longer moves, and nothing else.
> - [ ] Leaving anything midway leaves no sound behind.
> - [ ] If the sound can't load, the switch goes back to off and says so. The harbor works as before.
> - [ ] Nothing is told by sound alone.
> - [ ] The CSP doesn't change, and every size stays within design §9.
> - [ ] I listened to it on the preview, on a computer and on my phone.
>
> **Test approach:** unit tests for the rules, with a failing test first; component tests for the switch, with storage that
> throws and a browser without Web Audio; e2e for off by default, on, off, remembered, keyboard, a hidden tab, and a failed
> load. They read what should play from the scene's test hook, since a test can't listen.
