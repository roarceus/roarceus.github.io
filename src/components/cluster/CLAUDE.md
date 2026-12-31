# Cluster map and 3D scene conventions

- 3D clones (#249): Scene3D follows `$liveSnapshot`, places clones with `cloneSlots` (kept in a
  module-level map, so a rebuild keeps their slots) and `withClones` (`layout.ts`), and adds or removes
  their meshes (`addPod`, `removePod`), pick targets, labels, and object list rows; the adapter's `add`
  gives a clone its pod's node, skills, and size, and a crane brings it. `__scene3d.screen('pod:<clone>')`
  is null until it's drawn. The phone window pages the pod row, so its hit areas are checked at 1280.
- **Places (#306, #343):** `places.ts` puts islands around the lighthouse by role (direction) and recency (distance): never name a
  node there. A place has a `front`, and all on the island is turned by it. One unit is the concept's. After any change run
  `sail.test.ts`, `helm.test.ts` with `HELM_SEEDS=30`, `targets.test.ts`, and `camera.test.ts`.
- **Landmarks (#343):** `landmarks.ts`, `grounds.ts` (what fills an island around one, mirrored with `side`; keep the path, the
  quay, and the building clear, `grounds.test.ts` checks; a building itself isn't mirrored), and `groups.ts` are a lazy chunk that loads after the bay, with its own list of tokens and
  the bay's kit (`bay-kit.ts`). A landmark is a child of its island, so it picks as it. Its one moving thing casts no
  shadow, and only `drift` steps it. The lighthouse's railing is `decor` with no raycast, or it changes the tower's pick square.
- **Huts (#365):** `HUT` (`places.ts`) has a place for each side of the quay. `landmarks.test.ts` measures the ground under the walls
  with every landmark, since an island without one has no path to stand on.
- **Booth (#344):** `lib/scene/booth-place.ts` alone says where the deck is (the helm's water and the tests read it), `lib/state/booth.ts`
  is the one place that ends a visit: whatever moves the camera on changes the selection or opens a card, and `run.ts` ends it for any
  other command. Never end it from a new spot in the scene: call `leaveBooth()`. `booth.ts` fades by how far the camera is zoomed out (`FAR`),
  never by how far the booth is: turned around at home it must stay. A thing added to the scene picks before its first frame, so `show`
  places it at once (`updateWorldMatrix`), as `addPod` does: else it takes the clicks of the lighthouse island, in the scene's middle (#400). What only takes clicks hides its material, not itself (`shows` in `pick.ts`). Its materials light themselves a little: under the awning my face would be too dark. The card reserves
  room for the helm's buttons (above it on phones, under it on the desk); check `booth.spec.ts` at 1024x700 and 844x390 after adding a plank.
- **The booth on upright phones (#354):** `boothSideView` looks along the pier, on screens under 600px wide (`upright` is for
  tablets too, and they keep their view). After moving the booth, the pier, or the ship's dock, run
  `booth.spec.ts`: the ship must not cover the counter, nor the booth or its bubble a pod.
- **Lazy chunks after a deploy (#346):** the deploy removes the old ones. `reloadInto` (`lib/state/reload.ts`) reloads the page once
  to step inside a pod; the bay, the landmarks, and the helm do without their chunk.
- **From above (#343):** `overviewSlide` slides the picture as the camera goes out, since the lighthouse it turns around isn't
  the harbor's middle. It works from `applyShift`, so anything else that shifts the view goes through that.
- **Islands (#307):** `islands.ts` draws an island's scenery as one mesh with a color per vertex (`merged`), so it can't
  be recolored: a selected or focused node shows `objects.outlines`, a ring along the edge of its grass (#343). `sea.ts` is the sea, whose
  waves run in the shader, and the sky. A kubelet's place in the layout is its light, so packets end there.
- **Idle motion (#307):** the sea, the huts' lights, and the heartbeats never rest. `draw` returns `ambient` while only
  they move, which the loop caps at 30 a second (`beating`: 60, while a heartbeat flies), and `__scene3d.moving()`
  stays false. Heartbeats (`gull.ts`) run on `idleClock`:
  anything on `clock` draws every tick. After a slow frame idle motion waits four times as long (`SLOW`), so the page stays
  quick in software rendering.
- **What a frame costs (#382):** `frameCosts` in `fps.ts` times each drawn frame for the fps and sharpness checks: the longest wait
  for the browser until the next draw, or the time until the GPU was done with it (a WebGL fence), whichever is longer.
  Neither is enough alone: a slow GPU leaves the browser quick, and software graphics answer the fence at once. Never go back
  to counting ticks: the flat map then never came, not even at 2 frames a second.
- **Slow while it loads (#389, #390):** the fps check judges nothing until the last part (the plunger) is there, or `JUDGE_MS` after the first
  frame. Loading also makes the scene draw fewer pixels, so `judge` starts `sharpness` anew then, once: a scene that's slow by itself drops again.
- **The canvas hides under the flat map (#391):** Chrome and Edge draw a canvas that lost its context white, and WebKit its last picture.
- **Loading in parts (#383):** what builds the harbor is a generator, and `inParts` (`parts.ts`) gives the page a turn about every 5 ms.
  WebKit fits a whole frame into each turn, so there it's every 30: time both browsers after a change to it.
  Anything new that takes longer than that gets a `yield`. What only shows up later (a gull, a packet) needs a hidden twin in the
  scene from the start (`primer`), or its shaders are made in the middle of a frame: 60 ms for the first gull. On phones 3D waits for
  the first paint, since a WebGL context asked for earlier blocks the page until then.
- **Without a GPU (#411)** the page waits at the end of a frame, or at its next question to WebGL, until all it sent is drawn. So the loop
  sends one frame at a time there (`holds` in `fps.ts`), and where the browser lacks `KHR_parallel_shader_compile`, what joins after the
  first frame brings in four new shader programs a frame (`bring-in.ts`), then fades. Such a program is made when it's first drawn, about
  0.1 s each. Every frame more delays each part after it: one too many per part cost 1.5 s in all. With a GPU nothing of this runs. A mesh that's still out has layer 0 off: `visible` is for everyone else.
- **Shadows (#307)** are drawn again only when asked: a new thing that moves a caster must set `shadowsDue` or count in
  `casting`, or its shadow stays behind. Idle motion must never move one.
- **Colors (#307):** ACES tone mapping changes every lit color, so compare with the concept on screen, not by hex. The
  sky skips it.
- **Two levels (#306):** `cloneSlots` fills the ground first and keeps nothing over an empty place; `stacks` says who
  stands on whom. In 3D an upper pod hops to the ground while a crane has the lower one (`link.stack`), and a covered pod
  never rises; in 2D `data-top` and `--under` do the same. The 2D map appends upper and waiting clones after every other
  pod, so they paint over them: don't sort them.
- **Barges (#306, #308):** one per live node, always in the layout, up only while something waits (`objects.barges`,
  `data-barge`'s `data-open`). `link.moor` says where pods wait; `pod-motion.ts` alone calls and steps the barges, since
  one sinks only after its last pod left (`leaves`, or a lift's `berth`). The crane takes pods off a barge with
  `barge.inReach` (wide screens); from any other they shrink and come up by the pier.
  A pod grows on the deck once the barge is up (`comes`), and the queue moves up once the first is clear (`held`). The foam shares the sea's `tide` and `swell`. The raft is for projects with no node, none today.
- **Lighthouse (#309):** `control-plane.ts` and `flags.ts`. A part or flag picks within 24px of its pick box when
  nothing drawn is under the pointer, and a flag within 12px over a part, never over a pod (`pick.ts`). Its pick box is
  each mesh's own geometry (`targetBox`), never its children: the beam is `decor` and 46 units long. Children that
  share a part's material (the arrow, the ring) are its `followers` in the adapter. While the island is under 150px wide
  a tap on a part or certificate is a tap on the island (`homesOf`), which glides in. `targets.test.ts` measures every
  pick square (44px or more); etcd is exactly 44 on the desk, so a move of a part or flag can fail it. It also checks
  the controller manager's name stays under the wheel and over the island's. A label's `fallbacks` (the apiserver's,
  down the tower) replace the spot outward that `labelSpots` gives other parts.
- **The 2D map (#313)** has its own spots, in `lib/scene/flat.ts`: seen from straight above, in the 3D order, by role and age, never by name.
  `ClusterMap.astro` puts `FlatIsland`, `FlatControlPlane`, and `FlatName` together. A scoped style there doesn't reach into those: wrap it in
  `:global()`. `data-berth` on a link is the ship's way from home to its island (`data-dock` is taken: it marks the desk's cards). What a barge says stays
  out of the island's link, or axe fails its name (2.5.3). `data-pods` marks a count map-sync keeps up to date: live islands only.
  Under 4.6 px a unit names drop their second line and move (`data-tight`), so check 320x568, 844x390, and 900x700 with the details open after any change.
  Pods stand on light ground, told by their dark outline (3:1): never fade that, only the fill.
- **Reach (#343):** a small thing picks from around it only while all of it is in front of the camera (`onScreen`), and over
  an island only if it stands there (`standsOn`). Behind the camera a box projects mirrored and covered the page.
- Picking caches its targets until `targets()` returns a new map: replace `clusterKeys`, never change it
  in place (a hover before `scale` left clones unclickable). The object list's Tab stop is kept by key.
- **Cranes (#308):** `pod-motion.ts` alone moves pods. It works out each one's place from the layout and what the game
  says is there, every frame, and a lift only plays on top: never store a pod's position anywhere else, or an
  interrupted lift leaves it there. One lift per island; a new one lands the one before. A taken pod stays in the scene,
  hidden, on its place, so its label stays; picking skips it. The camera goes to a pod's place (`podPlace`), not to its
  mesh. `lib/scene/lift.ts` has the times, which the game's steps wait for.
- **Ship (#310):** `lib/scene/sail.ts` alone knows where the ship is: tell it a port (`steer` in Scene3D) and it ends
  there, from wherever it was. Its rounds (`keepOut`) also cover barges that are under water, since one may come up.
  After moving an island, pier, or barge, run `sail.test.ts`: it sails every trip in both arrangements, after every
  earlier port, and fails if the hull touches one. The heading depends on where the ship came from, so test that too.
  Either side may face the island: it's picked as the last turn starts, from how the ship lies then, or it spins.
  A hop to `kubectl` is `home`: it ends at the ship's place now. Rocking is idle motion; sailing redraws shadows.
- **The ship stays (#386):** only a selection moves it. After any change call `steerOn`, never `steer`: with nothing selected, or the contact
  form, the ship stays, or ends its trip. `adrift` is only for a ship left by hand, whose camera stays too. The lighthouse's dock is the berth.
  Only a new scene and a lost connection send the ship home by themselves. `map-sync.ts` has the same rule.
- **Leaving the helm (#387):** `stop()` gives back what lets the ship coast to rest. `coast` in Scene3D runs it until `steer` or the helm takes the
  ship, and the camera goes along only while it isn't home. Never drop the speed in `leaveHelm`: both stopped dead.
- **Helm (#329):** `lib/scene/helm.ts` has the water, the steering, and the way to a dock from any spot; `scene3d/helm.ts`
  has the keys, the held pointer, and the camera. Both load only when someone takes the helm: import nothing but types
  from them in the scene. The ship is put somewhere only through the sailor's `put`, which also gives it the pilot
  for the next trip. `adrift` in Scene3D keeps a ship left by hand where it is until a selection moves it. Everything
  that selects, goes home, steps inside, or rebuilds must call `leaveHelm`. The helm's Esc runs on the body and uses
  the event up, before the page's own on the document. `helm.test.ts` steers at random and then docks: after moving an
  island, pier, or barge, run it with `HELM_SEEDS=30`. `Take the helm` is `[data-helm-button]` in the row at the bottom
  (#359), `Boost` and the helm's words are in `[data-helm]`, and `Dock` in `[data-mooring]`, which `placeDock` moves over the pier each frame, clear of where `Boost` (`[data-boost]`) is
  measured to be (`lib/scene/dock-place.ts`, #357): never a fixed distance, since the corner's buttons move with the cards. `__scene3d.moorAt(x, y)` puts the pier anywhere for a test. The labels keep clear of both. At the
  helm OrbitControls gets other `mouseButtons` and `touches` (the right button turns), which `stop()` puts back. Only
  barges that are up (`risen`) stop the ship, except one that comes up under it; its own trips keep off all of them.
  `boost()` takes the button and Shift alike, and tells the scene, which lights the button and strengthens the wake. OrbitControls swaps turning and panning while Shift,
  Ctrl, or Cmd is down, so `beforeDown` swaps them first. Everything on the ship stays within `HULL`, tires and bridge
  wings too, or it cuts through piers; what must be bright from behind goes in `lit`.
- **Bay (#339):** `lib/scene/bay.ts` alone says where the shore, rocks, buoys, and finds are; the drawing (`scene3d/bay*.ts`,
  `buoys.ts`), the water, and the camera read it, so nothing is drawn where the ship could sail through it. A new solid thing goes in its `solids`.
  It's a lazy chunk that `loadBay` in Scene3D asks for once, after the first frame; the helm waits for it, and gets only the
  harbor if it failed. Its shaders are made first (`compileAsync`), and it's built in parts with frames in between. Anything that goes around the bay is cut into
  pieces, since three.js draws all of a mesh that's partly in view (at most 85,700 triangles and 140 calls at home, with the whale up; 87,000 and 155 on a phone held sideways, which sees more). It fades in by leaving pixels out (`fades` in `bay-kit.ts`), so take
  materials from the kit. `drift` in `sea.ts` moves the water with the view by whole cells; the sky and the sun follow smoothly, or the sun jumps. After a change to the shape run
  `HELM_SEEDS=30` on `lib/scene/helm.test.ts`. A trip home is planned in parts (`PART`): the search is a generator, and the ship waits.
- **Animals (#340):** the rules are in `lib/scene/` (`animals.ts` steps `whale`, `seals`, `dolphins`, and `fishing`), and a lazy chunk
  that the bay loads draws them. What moves and is solid goes in `solids()`; the helm reads it as `movers`. They're idle
  motion, so none casts a shadow. `hull.ts` is apart from `swimmers.ts` to keep the helm's chunk small. The whale only comes up
  in view (`inView`, `sees`): after moving an island or the home camera, count how often `whale.call()` finds a spot at
  1280x800 and 390x844 (over half of the calls now). Phones see the water past `northeastern` only.
  Before you call a whale in a script, `rest()` it, or you watch one that was already up. `splash.ts` has fixed pools: keep its pieces to a few
  triangles, since hundreds are out at once. After a change to where they go, run `HELM_SEEDS=30` on `lib/scene/animals.test.ts` too.
  Both files with 30 seeds take long: split them by seed, `-t "seed (0|1|2|3)\b"` and so on. The animals settle after the
  bay shows, so with motion off something must ask the loop for a frame (`settled`). What a visitor should find has to
  show within seconds: nobody sails for minutes without a stop.
- **Plunger (#367):** `lib/scene/drift.ts` alone says where its raft goes, `scene3d/plunger.ts` draws it, and both stay in its own lazy
  chunk: the scene's has no room. After moving an island, a pier, or the home camera run `drift.test.ts`, which sails visits at every home
  view. Its place goes to the helm and the animals through the bay's `plan.raft`, and to the ship's trips through `mind`, so give
  whoever must keep off it `plan`, not the bay itself. Names move off it through `covers()`, only once it `drifted` far enough, and not while something is selected: its names come first then. It patches its
  material's shader, so it has a `customProgramCacheKey`: three.js's own key is the text of `onBeforeCompile`, the same for all of `fades`,
  and it would get another part's program. The booth's light (`near`) never shows for that reason, and has to stay so: I prefer the
  booth without it. It only ever breaks, and comes up by itself, whatever fails. A press goes through `push`, never `runCommand`: it waits for the words and runs `chaos start --watch`, whose steps
  break the pod once the camera is there (`LOOK_MS`, longer than `GLIDE_MS`) and print only then. `plunger-object.ts` spells its commands out, since importing the chips there puts them on the plain page.
- **The flat plunger's name** comes from its content: the raft's `img` label, then the words on the bubble that show. Don't give the link an
  `aria-label`: it wouldn't match while the bubble says something else.
- **A new sound:** measure it through the whole chain of `sound.ts` with the sea, wind, and music on, above 250 Hz: small speakers play
  little under that. The first boom matched its sample and still couldn't be heard.
- **A pod that breaks (#367):** `smoke.show` in `containers.ts` starts it for a container that's new there, so the adapter calls it before it paints
  the pod red. A step of 0 (motion off) ends it, and what already failed as the scene is drawn never plays it.
- **Losing the connection (#341):** `lib/scene/signal.ts` has the rules, `lib/scene/opening.ts` the water past the buoys, and `scene3d/signal.ts`
  draws it. The bay loads that file (`bay.signal()`): loaded beside the bay it cut what both use into one more file, 350
  bytes. The same goes for a nanostores atom outside startup's code, which pulls `atom` out of it and costs startup 180 bytes,
  so the cards take what they show from the scene's state. The helm asks `locked()` for every input itself, never only the
  button. `weather()` runs after everything else has placed itself in a frame. Whatever leaves midway goes through `skip`
  or `dispose`, which put back fog, lamps, sunset, names, the page, and lock: add what a new effect changes there and to `wellAgain` in `signal.test.ts`.
  For the first half second `data-connection` is `fading`: the page fades with the picture and is `inert` (#410). Then
  `data-connection='lost'` on the root hides all but the canvas and `[data-signal]` (`global.css`): what has to show then
  goes in there. At the end it's `back` for a second, while the rest fades in: a new wrapper beside the canvas with no box of its own needs
  `contents`, or what's in it pops up. The sun is the first child of the bay's sky, and sets with `dusk`.
- **Bottle (#341):** `bottleNote` (`lib/state/bottle.ts`) alone opens and closes it, and folds the other cards. `card-focus.ts` has
  the focus for it and the booth's card: only the keyboard gets it back, or the next key to steer draws a ring where it went.
- **Camera at the helm (#339):** `lib/scene/land-view.ts` moves it closer to the ship or up before land or the lighthouse gets in
  its way, and looks to both sides for that, since a turn swings the camera faster than it could rise.
- **Searchlight (#329):** `searchlight.ts`, in the helm's chunk. One more light in the scene means other shaders for every
  lit material, so it compiles them first and keeps the light hidden until they're ready: adding or showing a light any
  other way stalls a frame by a third of a second. It finds what it hits by material (standard, not see-through, not
  `decor`), never by `castShadow`, which phones have off. The cursor is hidden with a class.
- **Beam (#332):** `sweep.ts` adds the lighthouse's light to a material's shader. `own` in `build.ts` gives it to every
  solid standard material, so one that sets its own `onBeforeCompile` (the sea) must call it there. `clone()` leaves
  `onBeforeCompile` out: copy it, the same function, or three.js makes another program. A selected part's program is
  the hidden `primer`'s (`build.ts`), which is compiled before the scene shows: a change to either one's material can stall
  the first click. `haze.ts` is the air in both beams.
- **Cursors (#333, #338):** `pick.ts` sets `data-cursor` on the canvas and `styles/cursors.css` draws it. OrbitControls sets
  `style.cursor` when it lets go of the canvas, which beats any stylesheet: clear it after making new controls.
- **Soft lights:** take their material from `shining` in `geometry.ts`, and per-instance fades from `fading`.
- **Containers (#308):** one shape in grays times a material per phase. The focus outline is a child of the mesh, hidden
  at rest. Smoke is one `InstancedMesh` and idle motion, so it runs after `link.step` and casts no shadow.
- `__scene3d.state()` has `smoking` (failing pods) and `lifting` (`out:asktrace`). The scene's floating pod labels read
  the game's phase too (#244).
- **The doors wait (#388):** the scene sends `Started` itself, once the bay, the landmarks, and the booth stand, or `WHOLE_MS` after its first frame.
  What loads after the harbor goes through `appear`: whole at once behind the closed doors, else faded in. A fade seen through the doors is all dots.
- **Arrival (#312):** the head script (`hold.ts`) alone starts and ends it, before any island: ask with
  `endArrival()`, never by taking `data-arrival` off. `lib/state/arrival.ts` prints the events and opens the locks in
  line, each timed from when the last one really opened. `lib/scene/cell.ts` has one list of faces for the page's drawing
  (`cell-drawing.ts`, build time only) and the 3D doors (`flight.ts`, its own chunk), so a change to one shows in both;
  the turned arms' lengths are numbers in `Arrival.astro`, which `flight.test.ts` checks. Its colors carry its light: no
  real one. While `flight` exists it has the camera, and `land()` gives it back: anything that moves the camera calls
  that first. `astro.config.mjs` loads `hold.ts` with plain Node to hash the script, so it imports by relative path.
- The adapter takes pod sizes from the layout (`podSizes`), never from the meshes (#242: pods vanished on a click).
- Low fps (#235): the loop draws nothing while the tab is hidden, so in a draw `document.hidden` is always
  false; `onTick` says whether it was hidden since the last frame.
- **Room (#311):** `lib/scene/room.ts` serves both maps; `__scene3d.room()` says when 3D shows it; the 2D map
  sets `data-inside` and swaps its viewBox for the room's, drawn as the 3D camera sees it (`see`). Drawn small it gets
  `data-tight`, which hides the names. The room's view must stay within `cameraLimits` inside, or the glide ends in a jump.
  It adds no light, which would compile every shader again: `inside()` moves the sun instead.
- **Cards (#304):** `insets.ts` says what the open cards leave free. Scene3D reads every `[data-details]`,
  `[data-dock]`, and `[data-scene-header]` (a card at the scene's top takes the top, #305), so a new floating card
  needs one of those. `--header` on the body (header-size.ts) is the header's height: the object list starts under it. A card that folds alone only slides the picture, and the terminal not even that: only its prompt counts, in the row of buttons (#359);
  a command's glide is worked out again on the next frame (`due`, `refit`), once React has drawn the cards.
- The header's dark fade is in the stage (`data-header-fade`), over the scene and the maps and under the 3D labels. Labels
  keep off what the header and the groups at the bottom show (`LABEL_COVERS`), not their whole strips (#309, #359), and off
  the lighthouse's lamp (`lampBox`) while nothing is selected.
- The 2D maps and the fallback notice sit in their own box beside the scene slot (`ClusterStage.astro`). WebKit gives an
  item of a subgrid half the window's height once that grid gains, loses, or hides a child (#322, #309): the slot, where
  3D mounts, must not be a grid, and nothing may add or hide a direct child of the section.
- Waiting for an idle moment always needs a limit (`client:idle={{ timeout }}`, `IDLE_LIMIT_MS`): Chromium can stop giving
  them when the window changes while the page loads (#309).
- **Scene:** OrbitControls ends a press after our click handler, so `onPick` ends the drag itself.
- Inside a pod only the room moves the camera: anything that glides it checks `inside` first. Leaving puts it just
  over the pod, so something must glide on from there: the selection, or home when nothing is selected (#293).
- `describe node` doesn't move the camera; `describe pod asktrace`
  glides it.
- A tab that runs no animation frames (hidden or in the background) never draws 3D, so the map shows
  when the 6 s hold ends; 3D takes over once the tab is shown. This was #189 (not a bug). A background
  tab can flash the map for a moment when shown.
- **Frames (#304):** the loop (`scene3d/loop.ts`) draws a frame anyway when the browser hasn't called back
  in 500 ms (CI's WebKit can drop one, which froze the scene mid-motion), and stops for good on `pageswap`
  so the view transition gets a quick snapshot. Such a frame says `wasHidden`, so where every frame is that slow, what counts
  no time for hidden frames never ends, and what counts all of a slow frame's skips things: the turn of the light counts at most 0.75 s (#368). The card sizes arrive after the refit frame, so a glide that
  ran before them waits in `late` and is worked out again from where it began. A slow scene draws fewer
  pixels (`sharpness` in `fps.ts`). A double click uses the browser's click count where it gives one.
- **Sound (#350):** a new thing that's heard is a rule in `lib/scene/sound.ts` (pure, tested), a value in `readHarbor`'s
  `Harbor`, and a sound in `sound-harbor.ts`. The sound asks for the harbor itself, so the scene never calls it. The rules
  import only types from the scene's lazy code: a value would split its chunk. Playwright's WebKit on Windows has no Web Audio, so its tests skip there.
- **Clouds and the breeze (#371):** `lib/scene/clouds.ts` and `breeze.ts` have the rules, `scene3d/air.ts` the drawing. The clouds hang on
  `sea.sky`, never in the bay's own `sky` group: `signal.ts` sets the opacity of everything in there, and a part without a material of
  its own keeps the helm from starting, with no error. `HALF_WIDE` has to match `SHAPES` (a test checks it). They're gone above
  a height of 120, since from above they'd lie over the sea and break that view's limits. `__scene3d.bay().air.blow()` starts a breeze.
  Its streaks stay where they start, so they fade for a camera that goes around them: from the side a curl is a ring.
- **The turn of the light (#362):** `scene3d/turn.ts` has the camera only while a frame is drawn, and gives it back before the next, so
  the scene never knows. Its path is `lib/scene/turn.ts` (pure, tested). `html[data-turn]` is `on` while the buttons are gone, then
  `over` while the camera comes home under them. The labels wait for both.
- **The low sun's glare (#343, #362)** tiles the sea's flat faces from some places: `sea.glare` takes it away for the turn only.
- **The camera for a game command (#362):** `follow` in `Scene3D.tsx` knows one by `$lastRun`, which `run.ts` sets after the
  selection, so it follows again then. The terminal counts for it only while the camera is on its way (`acts`, `left`).
