import { useStore } from '@nanostores/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ACESFilmicToneMapping,
  PCFShadowMap,
  PerspectiveCamera,
  Vector3,
  WebGLRenderer,
  type Object3D,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

import { BOOTH_NODE } from '@/lib/commands/booth';
import type { ClusterSnapshot } from '@/lib/content/snapshot';
import { cloneSlots, stacks, waitingOn, type ClonePlaces } from '@/lib/scene/clones';
import { dockPlace } from '@/lib/scene/dock-place';
import type { GroupLine } from '@/lib/scene/groups';
import { cardInsets, freeArea } from '@/lib/scene/insets';
import type { LabelItem } from '@/lib/scene/labels';
import { labelItems, labelSpots, lampBox, partsShown } from '@/lib/scene/labels';
import { sceneLayout, withClones, type SceneLayout, type Vec3 } from '@/lib/scene/layout';
import { createClock } from '@/lib/scene/motion';
import { objectCommand, sceneObjects, type SceneObject } from '@/lib/scene/objects';
import {
  HEARTBEAT,
  heartbeats,
  kubectlPoint,
  packetPlan,
  routeOf,
  schedulerAt,
  schedulerSpin,
  type Route,
} from '@/lib/scene/packets';
import { PLUNGER, PLUNGER_ROW } from '@/lib/scene/plunger-object';
import { ROOM_VIEW } from '@/lib/scene/room';
import { nodeOf, portOf } from '@/lib/scene/sail';
import type { Harbor } from '@/lib/scene/sound';
import { $arrival, arrivalEvent, endArrival } from '@/lib/state/arrival';
import { $booth, leaveBooth, visitBooth } from '@/lib/state/booth';
import { BOTTLE, bottleNote } from '@/lib/state/bottle';
import { $game, $gameRoute, $liveSnapshot } from '@/lib/state/game';
import { onOther } from '@/lib/state/intro';
import { $motionPaused, $reducedMotion } from '@/lib/state/motion';
import { $panel, $panelOpen, closePanel, keepsCamera, pickedPart } from '@/lib/state/panel';
import { progress } from '@/lib/state/progress';
import { reloadInto } from '@/lib/state/reload';
import { $lastRun, leavePod, runCommand } from '@/lib/state/run';
import { $homeView, $insidePod, $intro, $sceneFilter, $sceneMode, $steering } from '@/lib/state/scene';
import { $selection } from '@/lib/state/selection';
import { $snapshot } from '@/lib/state/snapshot-loader';

import { connectScene } from './adapter';
import { bringIn } from './bring-in';
import { buildScene, pickTier, type SceneObjects, type Tier } from './build';
import {
  actView,
  boothSideView,
  cameraLimits,
  HELM_AWAY,
  farthest,
  focusView,
  helmRise,
  homeView,
  islandAngle,
  overviewSlide,
  roomViews,
  setLens,
  shiftView,
} from './camera';
import { DockPrompt } from './DockPrompt';
import { countsFrame, frameCosts, sharpness, watchFps } from './fps';
import { afterQueue } from './gpu-queue';
import { HelmButtons, HelmCorner } from './HelmButtons';
import { Labels, type LabelsHandle } from './Labels';
import { startLoop, type Motion } from './loop';
import { GLIDE_MS, glideCamera, type View } from './motion';
import { ObjectList } from './ObjectList';
import { createPackets } from './packets';
import { readPalette, type Palette } from './palette';
import { compileInParts, inParts } from './parts';
import { PauseButton } from './PauseButton';
import {
  createPicker,
  doubleClicks,
  focusAt,
  homesOf,
  pickable,
  reachable,
  startPicking,
  targetBox,
} from './pick';
import { SCENE_BUTTON } from './scene-button';
import { sceneScreen, watchScreen } from './screen';
import { SoundButton } from './SoundButton';
import { drawParts, partsOf } from './warm';

import type { BayScene } from './bay';
import type { Booth } from './booth';
import type * as Cards from './BoothCard';
import type * as Notes from './BottleNote';
import type { Flight } from './flight';
import type { Coast, Helm } from './helm';
import type { Landmarks } from './landmarks';
import type { Plunger } from './plunger';
import type * as Interior from './room';
import type { Room } from './room';
import type { LostSignal } from './signal';
import type * as Signals from './signal';
import type { LightTurn } from './turn';
import type { SceneFit, SceneProps } from './types';

/** The fog, in how far the camera is, but never closer than `least`: the far water fades out. */
const FOG = { near: 1.15, far: 2.9, least: 104 };
/** The lines around the kinds of islands show from this height, all of them this much higher; their tags from `tags`. */
const GROUPS = { from: 70, over: 45, tags: 90 };
/** At the booth the camera comes closer than anywhere else, and no further away than this. */
const AT_BOOTH = { minDistance: 4, maxDistance: 16 };
/** OrbitControls' damping: a drag settles instead of stopping dead. */
const DAMPING = 0.08;
/** The bay comes out of the dusk in this long. */
const BAY_MS = 1600;
/** How long the arrival's doors wait for that at most, from the first frame on (#388). */
const WHOLE_MS = 1000;
/** How long the low-fps check waits for the harbor's last part at most, from the first frame on (#315). */
const JUDGE_MS = 10_000;
/** The concept's: dusk is dark, so it's brightened a little. */
const EXPOSURE = 1.3;
/** Idle motion moves on by at most this many seconds a frame, after a pause too. */
const IDLE_STEP = 0.1;
/** Sharper than this costs GPU time nobody sees (design doc §10); phones have less of it. */
const MAX_PIXEL_RATIO = { desk: 2, phone: 1.5 };
/** The resizes and refits the test hook keeps, newest last. */
const FITS_KEPT = 20;
/** The picture's slide when a card opens or folds by itself. With a glide running it takes as long as that. */
const SLIDE_MS = 300;
/** A selected pod's floating label sits this far above it. */
const FLOAT = 1.6;
/** The ship's label is this far over the water, clear of its mast. */
const OVER_SHIP = 7.4;
/** How far the lighthouse's lamp room reaches from its middle. */
const LAMP_ROOM = 2;
/** How high over a pier `Dock` stands, and the room it keeps to the sides and to the cards, in pixels. */
const OVER_PIER = 1.6;
const DOCK_ROOM = 12;

/**
 * The 3D scene island (stage-4 Tasks 7 and 7b, ADR 0006): draws the cluster from the content snapshot,
 * connects it to the stores through the adapter, and reports ready after the first frame, which hides
 * the 2D map. Renders on demand (a resize, a selection, a filter). The canvas is decorative: the panel
 * and the terminal carry everything (design doc §12). A lost context hands the stage to the map; a
 * restore rebuilds the scene and reports ready again. Cleanup frees every geometry, material, and the
 * renderer, and is safe under a StrictMode double mount.
 *
 * Picking and the keyboard list (Task 8a): a click on an object runs its command (selection then comes
 * back through the stores, like a typed command), and a click on nothing does nothing. Esc and
 * `cluster-info` bring the camera home (#149).
 *
 * Labels (Task 8b, #149): every drawn frame places the labels (`lib/scene/labels.ts` says which show),
 * kept off each other and off the overlays.
 *
 * Motion (#150, the concept's): a new selection glides the camera to its object, and clearing it glides
 * home (a drag takes over). The visitor's ship sails along to the selected island (#310). Commands send packets
 * from it along their real Kubernetes route, and every kubelet heartbeats in turn, which lights its hut. The sea
 * and the heartbeats never rest, so while only they move the loop draws at most 30 times a second, or 60 while a
 * heartbeat flies (ADR 0014, rule 9); under reduced motion nothing moves, and state lands at once. Shadows are drawn again only when something that casts one moved (#307).
 *
 * The helm (#329): the visitor takes it with a button or a click on the ship, and steers until they leave it or select
 * something. Its code loads then (`helm.ts`).
 *
 * Phones (ADR 0008): lighter graphics, and the upright arrangement on an upright screen, so turning the phone
 * rebuilds the scene.
 *
 * Cards (ADR 0014): the details and the terminal cover part of the scene, so the picture slides until what the
 * camera looks at is in the middle of what they leave free, and the home view fits the cluster in there.
 */

/** At the bottom right, above the row of buttons (`--dock`) and left of `Show details` while that shows. */
const CORNER = `absolute z-dock right-3.5 bottom-[calc(var(--dock,0px)+0.75rem)] desk:right-6 desk:in-[main:has([data-show-details]:not([hidden]))]:right-37`;

type RoomModule = typeof Interior;
/** My cards at the booth (#344), once the first visit loaded them. Not `React.lazy` (#197). */
let BoothCard: typeof Cards.BoothCard | undefined;

/** The message in the bottle (#341), once the first visitor to read it loaded it. */
let BottleNote: typeof Notes.BottleNote | undefined;
/** The bottle's row for the keyboard; it runs no command. */
const BOTTLE_ROW: SceneObject = {
  key: BOTTLE,
  command: BOTTLE,
  label: 'message in a bottle',
  name: BOTTLE,
  detail: 'a message to read',
};
/** The cards past the last buoys (#341), once the first helm loaded them. */
let SignalWarning: typeof Signals.SignalWarning | undefined;

/** The open object list and what we put over the scene: the labels stay off them, as they do off the crumbs and legend. */
const OVERLAYS = '[role="toolbar"], [data-step-inside], [data-helm] > *, [data-mooring], [data-bottle]';
/**
 * What floats over the scene from outside it: the details, the row of buttons at the bottom with the open terminal, and
 * on the desk the header (#305), which is above a phone's scene.
 */
const CARDS = '[data-details], [data-dock], [data-scene-header]';
/**
 * What no label may cover. Of the header only what it shows: its empty middle is over the lighthouse, and counting
 * it sent the apiserver's name down the tower (#309). Of the row at the bottom only its groups, with open water
 * between them (#359).
 */
const LABEL_COVERS =
  '[data-details], [data-group], [data-scene-header] > *, [data-scene-overlay][data-on], [data-show-details]';
/** Where the game's clones sit, kept across rebuilds (a turned phone) so none moves. */
let clonePlaces: ClonePlaces = new Map();

export default function Scene3D({ onReady, onLost, onError, onSlow }: SceneProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  /** The drawn scene's objects for the keyboard list; empty while nothing is drawn. */
  const [objects, setObjects] = useState<readonly SceneObject[]>([]);
  /** The drawn scene's layout, for the labels. */
  const [scene, setScene] = useState<{ layout: SceneLayout; phone: boolean }>();
  /** Inside a pod (#191): the room's labels, in place of the cluster's. */
  const [roomLabels, setRoomLabels] = useState<LabelItem[]>();
  /** The kinds of islands, whose tags show from above, once their lines are drawn (#343). */
  const [groups, setGroups] = useState<readonly GroupLine[]>([]);
  /** The visitor is at the booth (#344), with its cards loaded. */
  const [counter, setCounter] = useState(false);
  /** The bottle's message is open (#341). */
  const [noteOpen, setNoteOpen] = useState(false);
  const closeNote = useCallback(() => helmRef.current?.close(), []);
  const focusRef = useRef<(key: string | undefined) => void>(undefined);
  const invalidateRef = useRef<() => void>(undefined);
  const labelsRef = useRef<LabelsHandle>(null);
  const topRef = useRef<HTMLDivElement>(null);
  /** The visitor steers the ship (#329), and the island whose dock is in reach. */
  const steering = useStore($steering);
  /** The groups at the bottom of the page that our buttons go in (#359). On the 2D map they stay empty. */
  const in3d = useStore($sceneMode).mode === '3d';
  const [helmSlot, viewSlot] = useMemo(
    () => ['helm', 'view'].map((name) => document.querySelector(`[data-slot="${name}"]`)),
    [],
  );
  const [dock, setDock] = useState<string>();
  const [boosting, setBoosting] = useState(false);
  /** Past the last buoys (#341): its cards, and whether the helm is locked. */
  const [warning, setWarning] = useState<Signals.Warning>();
  const [locked, setLocked] = useState(false);
  /** The helm's button, and `Dock` at its pier. */
  const leaveRef = useRef<HTMLButtonElement>(null);
  const mooringRef = useRef<HTMLDivElement>(null);
  const toLeave = useCallback(() => leaveRef.current?.focus(), []);
  useEffect(() => {
    if (dock !== undefined) invalidateRef.current?.();
  }, [dock]);
  const helmRef = useRef<
    Pick<Helm, 'dock' | 'boost' | 'look'> & {
      toggle: () => void;
      read: () => void;
      close: () => void;
      push: () => void;
    }
  >(undefined);
  /** How the harbor is now, for its sound (#350). */
  const harborRef = useRef<() => Harbor>(undefined);
  const readHarbor = useCallback(() => harborRef.current?.(), []);
  /** Step inside pressed from the keyboard: once the room's list is in, focus goes to it. */
  const focusRoomRef = useRef(false);
  const paused = useStore($motionPaused);
  const reduced = useStore($reducedMotion);
  const panelOpen = useStore($panelOpen);
  const selection = useStore($selection);
  const insidePod = useStore($insidePod);
  const game = useStore($game);
  const filtered = useStore($sceneFilter) !== undefined;
  // Pods with a node, as the panel's Step inside; never from inside one.
  const stepInto =
    scene && insidePod === undefined && selection?.kind === 'pod'
      ? scene.layout.pods.find(
          (pod) => pod.slug === selection.name && pod.node !== undefined && pod.cloneOf === undefined,
        )?.slug
      : undefined;
  // A pod's label shows its live phase: the game's over the snapshot's (ADR 0011).
  const clusterLabels = useMemo(
    () =>
      scene
        ? labelItems(scene.layout, {
            phone: scene.phone,
            parts: partsShown(selection),
            you: selection === undefined && !filtered,
            groups,
          }).map((item) => {
            const phase = game.pods[item.key.slice(4)]?.phase;
            return item.phase !== undefined && phase !== undefined ? { ...item, phase } : item;
          })
        : [],
    [scene, game, selection, filtered, groups],
  );
  const labels = roomLabels ?? clusterLabels;
  const onLabelsLayout = useCallback(() => invalidateRef.current?.(), []);

  // The button goes as the room comes in; from the keyboard, focus moves on to the room's object list.
  useEffect(() => {
    if (!focusRoomRef.current || !objects[0]?.key.startsWith('room:')) return;
    focusRoomRef.current = false;
    topRef.current?.querySelector<HTMLElement>('[role="toolbar"] button')?.focus();
  }, [objects]);

  // The labels stay off the object list, so a frame follows when it opens into a strip.
  const hasOverlays = objects.length > 0;
  useEffect(() => {
    const top = topRef.current;
    if (!hasOverlays || !top) return;
    const observer = new ResizeObserver(() => invalidateRef.current?.());
    for (const overlay of top.querySelectorAll(OVERLAYS)) observer.observe(overlay);
    return () => {
      observer.disconnect();
    };
  }, [hasOverlays]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    } catch {
      onError();
      return;
    }
    renderer.shadowMap.type = PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.toneMappingExposure = EXPOSURE;
    const gl = renderer.getContext() as WebGL2RenderingContext;
    /** Where the browser can't say when a shader is ready, whatever has new ones waits until the graphics made them (#411). */
    const settle = gl.getExtension('KHR_parallel_shader_compile') ? undefined : () => afterQueue(gl);
    /** What joined after the first frame and is still to be drawn, where that takes long. */
    let coming: ReturnType<typeof bringIn> | undefined;
    if (settle) {
      const compileAsync = renderer.compileAsync.bind(renderer);
      renderer.compileAsync = async (...args) => {
        const part = await compileAsync(...args);
        await settle();
        coming?.hold(args[0]);
        return part;
      };
    }
    const hook = window.__scene3d;
    const baseline = { ...renderer.info.memory };
    const camera = new PerspectiveCamera();
    let snapshot: ClusterSnapshot | undefined;
    // While the context is lost nothing starts: a draw would report ready over a dead canvas.
    let contextLost = false;
    let stop: ((freed: boolean) => void) | undefined;
    let fit: ((by: SceneFit['by']) => void) | undefined;
    /** Test-only: notes a resize or refit for e2e to print when a refit test fails (#191's WebKit flake). */
    const noteFit = (note: SceneFit) => {
      if (!hook) return;
      hook.fits.push(note);
      if (hook.fits.length > FITS_KEPT) hook.fits.shift();
    };
    const observer = new ResizeObserver(() => {
      if (!fit)
        noteFit({
          at: Math.round(performance.now()),
          by: 'canvas',
          width: canvas.clientWidth,
          height: canvas.clientHeight,
        });
      fit?.('canvas');
    });
    observer.observe(canvas);
    const cards = [...document.querySelectorAll(CARDS)];
    let onCards: (() => void) | undefined;
    const cardsObserver = new ResizeObserver(() => onCards?.());
    for (const card of cards) cardsObserver.observe(card);

    const start = (
      data: ClusterSnapshot,
      layout: SceneLayout,
      tier: Tier,
      palette: Palette,
      objects: SceneObjects,
    ) => {
      const { phone, arrangement } = sceneScreen();
      renderer.shadowMap.enabled = tier === 'high';
      // The arrival (SPEC §9): the page is still in the container. A scene rebuilt after the doors opened (a turned
      // phone) shows the harbor.
      if ($arrival.get() === 'opening') endArrival();
      arrivalEvent(
        'Created',
        `${String(layout.nodes.length)} islands, ${String(layout.pods.length)} containers`,
      );
      /** The way out of the container, until the camera is home. */
      let flight: Flight | undefined;
      let tookOff: number | undefined;
      /** The camera goes around with the light (#362). */
      let turn: LightTurn | undefined;
      const size = () => ({ width: canvas.clientWidth, height: canvas.clientHeight });
      const cover = (of: Element[]) =>
        cardInsets(
          canvas.getBoundingClientRect(),
          of.map((card) => card.getBoundingClientRect()),
        );
      /**
       * Of the terminal only its prompt, in the row of buttons: the harbor holds still when it opens (#359). A phone
       * doesn't show it.
       */
      const readInsets = () => {
        // On its way there only, so it holds still when the terminal opens or closes after.
        if (acts && heading) left = terminalEdge();
        const from = cover(
          cards.map((card) => {
            const prompt = card.querySelector('[data-fold] + *');
            return prompt?.clientHeight ? prompt : card;
          }),
        );
        return { ...from, left };
      };
      /** The camera is where a game command sent it (#362): it keeps clear of the open terminal, to its `left`. */
      let acts = false;
      let left = 0;
      const terminalEdge = () =>
        document.querySelector('[data-fold] [role=log]')?.getBoundingClientRect().right ?? 0;
      /** The row of buttons at the bottom (#359), with the open terminal. */
      const dockInset = () => cover(cards.filter((card) => card.matches('[data-dock]'))).bottom;
      /** What the cards cover, as last measured. */
      let insets = readInsets();
      const lighthouse = layout.controlPlane.position;
      const newest = layout.nodes.find(({ cordoned }) => !cordoned)?.position ?? layout.ship;
      const home = () => homeView(lighthouse, newest, size(), insets, arrangement);
      let ready = false;
      let live = true;
      let compiled = false;
      let drawn = baseline;
      let anchors = labelSpots(layout);
      /** The pod on top of each lower one (#306). */
      let under = new Map<string, string>();
      /** Inside a pod, where the room's labels go. */
      let roomSpots: Map<string, Vec3[]> | undefined;
      const point = new Vector3();
      /** The island whose dock is in reach. */
      let moored: string | undefined;
      const top = new Vector3();
      const chrome = canvas.closest('section')?.querySelectorAll('[data-scene-overlay]:not(ul)') ?? [];
      /** The selected pod's label follows it as it rises, and as a crane carries it. */
      const anchorsOf = (
        key: string,
        selected: string | undefined,
        lifting: readonly string[],
      ): Vec3[] | undefined => {
        if (roomSpots) return roomSpots.get(key);
        if (key.startsWith('group:'))
          return camera.position.y > GROUPS.tags
            ? landmarks?.groups.lines.find((line) => line.key === key)?.spots
            : undefined;
        if (key === 'you') {
          const [x, y, z] = objects.ship.at();
          return [[x, y + OVER_SHIP, z]];
        }
        const slug = key.startsWith('pod:') ? key.slice('pod:'.length) : undefined;
        // With another pod on top of it, its name goes over that one, unless the crane has it.
        const carried = lifting.some((lift) => lift.endsWith(`:${slug ?? ''}`));
        const above = carried || slug === undefined ? slug : (under.get(slug) ?? slug);
        const pod = objects.pods.get(above ?? '');
        if (!pod || (key !== selected && pod === objects.pods.get(slug ?? ''))) return anchors.get(key);
        top.copy(pod.position);
        return [[top.x, top.y + FLOAT, top.z]];
      };
      /** Test-only: where the pier is instead (#357). */
      let pierAt: { x: number; y: number } | undefined;
      /** Where a point of the harbor shows, in pixels from the scene's top left; it changes the point itself. */
      const onScreen = (at: Vector3) => {
        const { width, height } = size();
        at.project(camera);
        return { x: ((at.x + 1) / 2) * width, y: ((1 - at.y) / 2) * height };
      };
      /** Where the pier in reach is in the picture; a past island has only the spot the ship stops at. */
      const pierPoint = () => {
        if (pierAt) return pierAt;
        const at =
          moored === BOTTLE
            ? bay?.plan.finds.bottle.at
            : (layout.nodes.find(({ name }) => name === moored)?.pier?.at ?? layout.docks[moored ?? '']);
        if (!at) return undefined;
        const { width, height } = size();
        const over = onScreen(point.set(at[0], OVER_PIER, at[2]));
        // Behind the camera it comes out upside down: it's below the picture then.
        return point.z < 1 ? over : { x: width / 2, y: height };
      };
      /** Puts `Dock` over it, or as near as the header, the cards, and the buttons leave room. */
      const placeDock = () => {
        const prompt = mooringRef.current;
        const pier = pierPoint();
        if (!prompt || !pier) return;
        const { width, height } = size();
        const box = canvas.getBoundingClientRect();
        const boost = canvas.parentElement?.querySelector('[data-boost]')?.getBoundingClientRect();
        const { left, top } = dockPlace(
          pier,
          { width: prompt.offsetWidth, height: prompt.offsetHeight },
          {
            left: DOCK_ROOM,
            top: insets.top + DOCK_ROOM,
            right: width - insets.right - DOCK_ROOM,
            bottom: height - Math.max(insets.bottom, dockInset()) - DOCK_ROOM,
          },
          boost && new DOMRect(boost.left - box.left, boost.top - box.top, boost.width, boost.height),
        );
        prompt.style.transform = `translate(${String(Math.round(left))}px, ${String(Math.round(top))}px)`;
        prompt.style.visibility = '';
      };
      // Reads every rect first, then the label layer writes: one layout per frame.
      const placeLabels = () => {
        placeDock();
        const handle = labelsRef.current;
        if (!handle) return;
        const box = canvas.getBoundingClientRect();
        const overlays = [
          ...(canvas.parentElement?.querySelectorAll(OVERLAYS) ?? []),
          ...chrome,
          ...document.querySelectorAll(LABEL_COVERS),
        ];
        const reserved = overlays
          .map((element) => element.getBoundingClientRect())
          // The closed list is visually hidden: a 1px box.
          .filter((rect) => rect.width > 1 && rect.height > 1)
          .map((rect) => ({
            left: rect.left - box.left,
            top: rect.top - box.top,
            width: rect.width,
            height: rect.height,
          }));
        const { selected, focused, lifting } = link.state();
        // The names of what you picked come first: up close there may be no other place for them.
        const raft = roomSpots || selected ? undefined : plunger?.covers();
        if (raft) reserved.push(raft);
        const { lamp } = objects;
        // A name you picked may cover it: up close the lighthouse fills the picture.
        if (lamp.w > 0 && selected === undefined) {
          const middle = onScreen(point.copy(lamp));
          point.setFromMatrixColumn(camera.matrixWorld, 0).multiplyScalar(LAMP_ROOM * lamp.w);
          reserved.push(lampBox(middle, onScreen(point.add(lamp))));
        }
        handle.update({
          width: box.width - insets.right,
          // On the desk there's room between the groups at the bottom.
          height: box.height - (phone ? insets.bottom : 0),
          project: (key) =>
            anchorsOf(key, selected, lifting)?.map((anchor) => {
              const at = onScreen(point.set(...anchor));
              return {
                ...at,
                // Past the far plane or behind the camera.
                front: point.z < 1,
              };
            }),
          selected,
          focused,
          reserved,
        });
      };
      let settling = false;
      /** A crane works, or a pod hops or rises. */
      let working = false;
      let sailing = false;
      /** The ship's steering, while the visitor has the helm (#329). */
      let helm: Helm | undefined;
      /** Left while it moved, the ship coasts to rest (#387). */
      let coast: Coast | undefined;
      /** It moves the ship or the camera. */
      let steered = false;
      /** The visitor left the ship where it is: it stays there until something is selected. */
      let adrift = false;
      /** The connection past the last buoys (#341), once the helm has loaded it. */
      let signal: LostSignal | undefined;
      /** For the sound: `Boost` is held, the bottle's message is open, and how often the ship docked. */
      let rushing = false;
      let reading = false;
      let docks = 0;
      let sailFrame: number | undefined;
      /** Moves the ship and its wake on; true while either moves. */
      const sail = (now: number): boolean => {
        const moves = objects.ship.step(now - (sailFrame ?? now), $reducedMotion.get());
        sailFrame = moves ? now : undefined;
        return moves;
      };
      const clock = createClock({ reduced: () => $reducedMotion.get() });
      /** The heartbeats' own clock: they're idle motion. */
      const idleClock = createClock({ reduced: () => $reducedMotion.get() });
      let idleFrame: number | undefined;
      /** The land around the harbor (#339). */
      let bay: BayScene | undefined;
      /** An animal is up in it (#340). */
      let lively = false;
      let bayLoads: Promise<BayScene | undefined> | undefined;
      /** Fades in what loads after the harbor. Behind the arrival's closed doors it's there whole at once (#388). */
      const appear = (fade: (share: number) => void) => {
        const whole = $arrival.get() === 'loading';
        if (whole) fade(1);
        const start = () => {
          if (!whole) clock.add({ duration: BAY_MS, apply: fade });
          // What waited had no shadow yet.
          shadowsDue = true;
          loop.invalidate();
        };
        if (coming) coming.after(start);
        else start();
      };
      /** What each island was, and the lines around the kinds (#343). */
      let landmarks: Landmarks | undefined;
      const loadLandmarks = async () => {
        try {
          // Its shaders after the bay's, so the page can breathe.
          const [{ raiseLandmarks }] = await Promise.all([import('./landmarks'), loadBay()]);
          const raised = await raiseLandmarks({
            layout,
            nodes: data.nodes,
            objects,
            renderer,
            camera,
            canvas,
            shadows: tier === 'high',
          });
          if (!live) {
            raised.dispose();
            return;
          }
          landmarks = raised;
          raised.show();
          setGroups(raised.groups.lines);
          shadowsDue = true;
          appear(raised.fade);
          reach();
          loop.invalidate();
        } catch {
          // Offline, or after a deploy: the islands stay plain.
        }
      };
      /** My booth on `personal` (#344), and whether the visitor is at its counter. */
      let booth: Booth | undefined;
      let atBooth = false;
      const loadBooth = async () => {
        try {
          const { raiseBooth } = await import('./booth');
          const raised = await raiseBooth({
            layout,
            objects,
            renderer,
            camera,
            canvas,
            shadows: tier === 'high',
            phone,
          });
          if (!live || !raised) {
            raised?.dispose();
            return;
          }
          booth = raised;
          raised.show();
          appear(raised.fade);
          clusterKeys = new Map([...clusterKeys, ...raised.keys]);
          if (!room) {
            pickKeys = clusterKeys;
            setObjects(rows());
          }
          shadowsDue = true;
          reach();
          loop.invalidate();
          // Asked for before it was here, by a link.
          if ($booth.get()) {
            const typing = document.activeElement;
            // Whoever has begun to type meanwhile keeps the keyboard, and the island.
            if (typing instanceof HTMLInputElement && typing.value) leaveBooth();
            else {
              land();
              follow($selection.get());
            }
          }
        } catch {
          // Offline, or after a deploy: the command still prints my links.
        }
      };
      /** What breaks something (#367), once it floats out there. */
      let plunger: Plunger | undefined;
      /** It drifted far enough for the names to make room. */
      let drifted = false;
      const loadPlunger = async () => {
        try {
          // Without the bay the ship at the helm would sail through it.
          const [{ raisePlunger }, around] = await Promise.all([import('./plunger'), loadBay()]);
          if (!around) return;
          const raised = await raisePlunger({
            layout,
            objects,
            renderer,
            camera,
            canvas,
            arrangement,
            size,
            home,
            insets: () => insets,
            clock,
            draw: () => {
              loop.invalidate();
            },
          });
          if (!live) {
            raised.dispose();
            return;
          }
          plunger = raised;
          around.plan.raft = raised.solids;
          objects.ship.mind(raised.solids);
          raised.show();
          appear(raised.fade);
          clusterKeys = new Map([...clusterKeys, [raised.part, PLUNGER]]);
          if (!room) {
            pickKeys = clusterKeys;
            setObjects(rows());
          }
          loop.invalidate();
        } catch {
          // Offline, or after a deploy: the button still does it.
        }
      };
      /** The visitor took the camera since the plunger was pressed. */
      let took = false;
      const pushPlunger = () => {
        const last = $lastRun.get();
        took = false;
        plunger?.push(
          (command) => runCommand(command, 'link'),
          () => took || $lastRun.get() !== last,
        );
      };
      const rows = () => [
        ...sceneObjects(shown),
        ...(plunger ? [PLUNGER_ROW] : []),
        ...(booth ? [booth.row] : []),
        ...(bay ? [BOTTLE_ROW] : []),
      ];
      const shipAt = () => ({
        at: objects.ship.at(),
        heading: objects.ship.heading(),
        // Lost, it's put here and there: nothing may come up beside it.
        trip: signal?.locked() === true || (sailing && (!helm || helm.docking())),
      });
      /** Loads the bay, once; without it (offline, or after a deploy) the harbor ends where it did. */
      const loadBay = () =>
        (bayLoads ??= import('./bay')
          .then(({ raiseBay }) =>
            raiseBay({
              objects,
              layout,
              renderer,
              camera,
              canvas,
              phone,
              settled: () => {
                loop.invalidate();
              },
            }),
          )
          .then((raised) => {
            if (!live) {
              raised.dispose();
              return undefined;
            }
            bay = raised;
            raised.show();
            smallKeys = new Map([...smallKeys, [raised.bottle, BOTTLE]]);
            clusterKeys = new Map([...clusterKeys, [raised.bottle, BOTTLE]]);
            if (!room) {
              pickKeys = clusterKeys;
              setObjects(rows());
            }
            appear(raised.fade);
            loop.invalidate();
            return raised;
          })
          .catch(() => undefined));
      /** Moves the sea, the smoke, the lights, and the heartbeats on; true unless motion is off. */
      const drift = (now: number): boolean => {
        idleClock.step(now);
        if ($reducedMotion.get()) {
          idleFrame = undefined;
          objects.ambient(0);
          bay?.life()?.rest();
          bay?.step(0, shipAt(), controls.target.toArray());
          landmarks?.step(0);
          booth?.step(0);
          drifted = plunger?.step(0, shipAt()) ?? false;
          return false;
        }
        const dt = idleFrame === undefined ? 0 : Math.min(IDLE_STEP, (now - idleFrame) / 1000);
        idleFrame = now;
        objects.ambient(dt);
        lively = bay?.step(dt, shipAt(), controls.target.toArray()) ?? false;
        landmarks?.step(dt);
        booth?.step(dt);
        drifted = plunger?.step(dt, shipAt()) ?? false;
        return true;
      };
      // Paused until the shaders are compiled, so the first frame (which hides the map) never holds up the page.
      let roomFrame: number | undefined;
      /** Turns and flows the room's things; true while they move. */
      const roomMoves = (now: number): boolean => {
        if (!room) return false;
        const dt = roomFrame === undefined ? 0 : Math.min(0.05, (now - roomFrame) / 1000);
        roomFrame = now;
        return room.step(dt, $reducedMotion.get());
      };
      // The low-fps check (design doc §10) counts only motion after the arrival, never reduced motion. It reads what
      // a frame took, not how many there are: idle motion draws 30 or 60 a second on the fastest computer (#307).
      const costs = frameCosts(gl);
      // The test build leaves it off unless a test sets its limits: CI draws in software.
      const limits = hook ? window.__fpsWatch : {};
      const fps = limits && watchFps(onSlow, limits);
      let motion: Motion = 'still';
      let doors: ReturnType<typeof setTimeout> | undefined;
      /** The harbor's last part is there, or took too long. */
      let whole = false;
      /** Something that casts a shadow moved, or still does. */
      let shadowsDue = true;
      let castersMoving = false;
      let frames = 0;
      // A slow scene (CI's software WebGL, an old laptop) draws fewer pixels: motion stays smooth.
      let sharp = sharpness();
      const pixelRatio = () =>
        Math.min(window.devicePixelRatio, phone ? MAX_PIXEL_RATIO.phone : MAX_PIXEL_RATIO.desk) *
        sharp.scale();
      /** Flies out once the doors may open (#312); true while it does. */
      const arrive = (now: number): boolean => {
        if (!flight) return false;
        const opening = $arrival.get() === 'opening';
        if (opening) tookOff ??= now;
        if (flight.step((now - (tookOff ?? now)) / 1000)) return opening;
        endArrival();
        return true;
      };
      const draw = (now: number, idle: boolean): Motion => {
        refit();
        steered = (helm ? helm.step(now) : coast?.(now, !atHome)) ?? false;
        if (signal?.step(now)) steered = true;
        // Before the packets: a reply follows it.
        sailing = sail(now);
        const gliding = clock.step(now);
        const turning = roomMoves(now);
        working = link.step(now, $reducedMotion.get());
        // After the pods: the smoke follows them.
        const drifting = drift(now);
        // Damping: a drag's leftover speed, until it's gone. During the arrival the flight has the camera.
        settling = flight ? false : controls.update();
        // After the sea: the container rocks with the ship.
        const flying = arrive(now);
        signal?.weather();
        // The last frame of a move still changes where things are, so one more counts.
        const casting = working || turning || sailing;
        if (coming?.next()) loop.invalidate();
        renderer.shadowMap.needsUpdate = shadowsDue || casting || castersMoving;
        shadowsDue = false;
        castersMoving = casting;
        const back = turn?.frame(now);
        renderer.render(objects.scene, camera);
        back?.();
        frames++;
        // Nothing the labels follow moves with the sea, but the plunger's raft drifts under them.
        if ((!idle || drifted) && !flight && !turn) placeLabels();
        if (!ready) {
          ready = true;
          if (settle) {
            coming = bringIn(
              objects.scene,
              (material) =>
                (renderer.properties.get(material) as { currentProgram?: unknown }).currentProgram,
            );
            coming.know(objects.scene);
          }
          drawn = { ...renderer.info.memory };
          onReady();
          const booths = loadLandmarks().then(loadBooth);
          const judge = () => {
            if (!live || whole) return;
            whole = true;
            // Loading made it draw fewer pixels: from here on only the harbor itself does.
            sharp = sharpness();
            renderer.setPixelRatio(pixelRatio());
            loop.invalidate();
          };
          setTimeout(judge, JUDGE_MS);
          void booths.then(loadPlunger).then(judge);
          // The doors open on a harbor that's whole, or after a while on what there is.
          const open = () => {
            if (live) arrivalEvent('Started', 'opening the doors');
          };
          doors = setTimeout(open, WHOLE_MS);
          void booths.then(open);
        }
        if (!turning) roomFrame = undefined;
        motion =
          gliding || working || settling || flying || sailing || steered || turn
            ? 'moving'
            : drifting && (lively || packets.count().heartbeats > 0)
              ? 'beating'
              : drifting || turning
                ? 'ambient'
                : 'still';
        costs.drawn(now, motion !== 'still');
        return motion;
      };
      const loop = startLoop(draw, {
        holds: (now) => costs.holds(now),
        onTick: (now, hidden) => {
          costs.tick(now, hidden, (at, moved) => {
            if (sharp.frame(at, moved) !== undefined) {
              renderer.setPixelRatio(pixelRatio());
              loop.invalidate();
            }
            fps?.frame(
              at,
              countsFrame({ moved, arrived: flight === undefined && whole, reduced: $reducedMotion.get() }),
            );
          });
        },
      });
      loop.pause();
      const link = connectScene(objects, {
        palette,
        podNodes: new Map(layout.pods.map((pod) => [pod.slug, pod.node])),
        podSizes: new Map(layout.pods.map((pod) => [pod.slug, pod.size])),
        podMaterial: (slug, phase) =>
          objects.podMaterial(phase, layout.pods.find((pod) => pod.slug === slug)?.faded ?? false),
        podSkills: new Map(
          data.projects.map((project) => [project.slug, project.tech.map((skill) => skill.toLowerCase())]),
        ),
        invalidate: () => {
          // What it changes may move or fade a pod, and so its shadow.
          shadowsDue = true;
          loop.invalidate();
        },
      });
      const controls = new OrbitControls(camera, canvas);
      // It sets a cursor of its own on the canvas, over the harbor's (#333).
      canvas.style.cursor = '';
      controls.enablePan = false;
      controls.dampingFactor = DAMPING;
      // The camera glide (4c): from wherever the camera is to a new view; a drag takes over.
      let cancelGlide: (() => void) | undefined;
      let dragging = false;
      /** Whether the camera is on (or gliding to) the home view, which a resize refits. */
      let atHome = true;
      /** Where a running glide ends. */
      let heading: View | undefined;
      /** Restarts the glide this press stopped, if the press turns out to be a click. */
      let resumeGlide: (() => void) | undefined;
      // The cards' sizes come from a ResizeObserver, which runs after this frame's refit: a glide that started
      // before them is kept until it lands, to be worked out again when they arrive. Any new glide drops it.
      let late: (() => void) | undefined;
      const stopGlide = () => {
        cancelGlide?.();
        cancelGlide = undefined;
        heading = undefined;
      };
      const moved = () => {
        // A press alone moves nothing, so a click on nothing leaves the camera home (or on the room's view).
        if (dragging) {
          atHome = false;
          roomAtView = false;
        }
        loop.invalidate();
      };
      controls.addEventListener('change', moved);
      const dragStart = () => {
        dragging = true;
        took = true;
        const to = heading;
        if (to) {
          const home = atHome;
          // Still waiting for its cards, it keeps waiting once it picks up again.
          const waiting = late;
          resumeGlide = () => {
            atHome = home;
            glideTo(to);
            late = waiting;
          };
          // Stopped partway, a glide home isn't home.
          atHome = false;
        }
        stopGlide();
      };
      const dragEnd = () => {
        dragging = false;
        resumeGlide = undefined;
      };
      controls.addEventListener('start', dragStart);
      controls.addEventListener('end', dragEnd);
      const glideTo = (to: View, ms = GLIDE_MS) => {
        stopGlide();
        late = undefined;
        // The visitor's hand wins: a selection made mid-drag leaves the camera to them.
        if (dragging) return;
        const from = { position: camera.position.clone(), target: controls.target.clone() };
        // A drag's leftover speed would bend the glide: spend it, then put the camera back.
        const damping = controls.enableDamping;
        controls.enableDamping = false;
        controls.update();
        controls.enableDamping = damping;
        camera.position.copy(from.position);
        heading = { position: to.position.clone(), target: to.target.clone() };
        cancelGlide = glideCamera(
          clock,
          from,
          to,
          (position, target) => {
            camera.position.copy(position);
            controls.target.copy(target);
            controls.update();
            if (position.equals(to.position)) heading = undefined;
            // A pick before the next frame (right after a cut) raycasts from where the camera is now.
            camera.updateMatrixWorld();
          },
          ms,
        );
        loop.invalidate();
      };
      // The picture slides with its own glide: a card opens (or folds) a moment after the selection.
      let shift = { cx: 0, cy: 0 };
      let aimed = shift;
      let cancelShift: (() => void) | undefined;
      const applyShift = () => {
        const box = size();
        const out = room ? 0 : camera.position.distanceTo(controls.target);
        const slide = overviewSlide(camera, out, layout.nodes, box);
        shiftView(camera, { cx: shift.cx + slide.x, cy: shift.cy + slide.y }, box);
      };
      /** Reads the cards again and slides the picture to the middle of what they leave free. */
      const aim = (ms = SLIDE_MS) => {
        insets = readInsets();
        canvas.parentElement?.style.setProperty('--dock', `${String(dockInset())}px`);
        const { cx, cy } = freeArea(size(), insets);
        if (cx === aimed.cx && cy === aimed.cy) return;
        aimed = { cx, cy };
        cancelShift?.();
        const from = shift;
        cancelShift = clock.add({
          duration: ms,
          apply: (k) => {
            shift = { cx: from.cx + (cx - from.cx) * k, cy: from.cy + (cy - from.cy) * k };
            applyShift();
          },
        });
        loop.invalidate();
      };
      /** How much of the box the desk's cards leave free. A phone's window only slides a close view. */
      const cardShare = () => {
        const box = size();
        const free = freeArea(box, insets);
        return phone ? { x: 1, y: 1 } : { x: free.width / box.width, y: free.height / box.height };
      };
      /**
       * From above, the camera goes out until the whole harbor fits, and the fog thins out with it; from low down it
       * stops short of the shore (#343). A room has its own limits, and at the helm the ship has the camera.
       */
      const reach = () => {
        if (room !== undefined) return;
        const { fog } = objects.scene;
        const away = camera.position.distanceTo(controls.target);
        if (fog && 'near' in fog) {
          const from = Math.max(FOG.least, away * 1.3);
          fog.near = FOG.near * from;
          fog.far = FOG.far * from;
        }
        if (atBooth) {
          controls.minDistance = AT_BOOTH.minDistance;
          // On its way there it's still further out.
          controls.maxDistance = Math.max(AT_BOOTH.maxDistance, away);
        } else if (!helm) {
          controls.maxDistance = farthest(controls.getPolarAngle());
          // Leaving the booth it's closer than it may be, and glides out.
          if (inside === undefined) controls.minDistance = Math.min(cameraLimits().minDistance, away);
        }
        if (booth?.look(away)) shadowsDue = true;
        landmarks?.groups.show(Math.min(1, Math.max(0, (camera.position.y - GROUPS.from) / GROUPS.over)));
        if (!flight) applyShift();
      };
      controls.addEventListener('change', reach);
      /** The lens and the limits, for the box and where the camera is. */
      const takeHome = () => {
        const { width, height } = size();
        setLens(camera, width / height, arrangement);
        Object.assign(controls, cameraLimits(room ? roomReach() : undefined));
        reach();
        return home();
      };
      /** Out of the container, wherever the flight is: the camera is home, and the visitor's. */
      const land = () => {
        if (!flight) return;
        flight.dispose();
        flight = undefined;
        controls.enabled = true;
        atHome = true;
        fit?.('draw');
      };
      /** The cards the last view was worked out with. */
      let fitted = insets;
      const sameCards = () =>
        fitted.right === insets.right && fitted.bottom === insets.bottom && fitted.left === insets.left;
      /** The glide to work out again on the next frame. */
      let due: (() => void) | undefined;
      const goHome = () => {
        const { width, height } = size();
        // Mid-drag the camera stays the visitor's, so it isn't home and a later press still works.
        if (width === 0 || height === 0 || dragging) return;
        atHome = true;
        aim(GLIDE_MS);
        fitted = insets;
        glideTo(takeHome());
        due = goHome;
      };
      // What moves the camera often folds or opens a card too, which React draws before the next frame: the view
      // then goes with the cards as they are now.
      const catchUp = () => {
        if (!heading) late = undefined;
        if (!late || dragging || sameCards()) return;
        // Kept until the glide lands: a card that grows reports more than once.
        const again = late;
        again();
        due = undefined;
        late = again;
      };
      const refit = () => {
        // A press holds it: the glide it stopped picks up again once the press ends (a click on nothing).
        if (dragging) return;
        const again = due;
        due = undefined;
        if (!again) return;
        aim(GLIDE_MS);
        if (sameCards()) {
          late = again;
          return;
        }
        again();
        due = undefined;
      };
      onCards = () => {
        aim(heading ? GLIDE_MS : SLIDE_MS);
        catchUp();
        // A phone's window that closes over a home view made for what it left: back to the whole screen.
        if (phone && atHome && insets.right === 0 && insets.bottom <= dockInset() && !sameCards()) goHome();
      };
      // Esc and `cluster-info` bring the camera home, refitted if it's already there with other cards open.
      // Inside a pod the room keeps the camera (#293).
      const stopHome = $homeView.listen(() => {
        if (inside !== undefined) return;
        leaveHelm();
        goHome();
        // Nobody watches it out there: it sails home too.
        if (signal?.losing()) steer();
      });
      /** A pod's place, wherever a crane has it now. */
      const podPlace = (slug: string) => {
        const at = shown.pods.find((pod) => pod.slug === slug)?.position;
        return at && new Vector3(...at);
      };
      const roots = new Map([...pickable(objects)].map(([object, key]) => [key, object]));
      // `from` is where the first glide to it began: one worked out again mid-glide keeps that angle.
      const follow = (
        value: ReturnType<typeof $selection.get>,
        from = { position: camera.position.clone(), target: controls.target.clone() },
      ) => {
        // Inside a pod (or stepping in) the room has the camera; leaving hands it back.
        due = undefined;
        const run = $lastRun.get();
        // The panel says whose pod it is: a click's own run comes after its selection.
        acts =
          inside === undefined &&
          !phone &&
          value?.kind === 'pod' &&
          run?.id === $panel.get()?.id &&
          run !== undefined &&
          'result' in run.request &&
          run.request.result.game !== undefined;
        left = acts ? terminalEdge() : 0;
        // The limits of a visit that just ended would hold a cut home.
        endVisit();
        if (inside !== undefined) return;
        // Cleared: home, unless that glide already started, or the panel's list
        // keeps the camera (`top skills`, inventory §1).
        if (value === undefined) {
          if (!atHome && !keepsCamera($panel.get()?.target)) goHome();
          return;
        }
        if (booth && $booth.get()) {
          visit(booth);
          return;
        }
        const key = `${value.kind}:${value.name}`;
        const root = roots.get(key);
        if (!root) return;
        atHome = false;
        aim(GLIDE_MS);
        fitted = insets;
        // To a pod's place, wherever a crane has it now.
        const at = (value.kind === 'pod' ? podPlace(value.name) : undefined) ?? focusAt(root, key);
        // An island, and what stands on it, is seen from its front, which looks at the lighthouse (#343).
        const island =
          value.kind === 'node'
            ? value.name
            : value.kind === 'pod'
              ? nodeOf(shown.pods, value.name)
              : layout.markers.find(({ kind, id }) => kind === value.kind && id === value.name)?.node;
        const spot = layout.nodes.find(({ name }) => name === island);
        const kind = value.name === 'control-plane' ? value.name : value.kind;
        const onLighthouse =
          kind === 'control-plane' ||
          kind === 'component' ||
          (kind === 'certificate' && island === undefined);
        const angle = spot || onLighthouse ? islandAngle(lighthouse, spot?.position) : from;
        glideTo(
          acts && spot
            ? actView(angle, at, spot.position, cardShare().x)
            : // `upright` is for tablets too, which keep the view the other islands have.
              arrangement === 'upright' && size().width < 600 && key === `node:${BOOTH_NODE}` && spot?.pier
              ? boothSideView(at, spot.pier.angle)
              : focusView(angle.position, angle.target, at, kind, arrangement, cardShare().y),
        );
        due = () => {
          follow(value, from);
        };
      };
      /** To the counter (#344): the other cards fold, and mine comes. */
      const visit = (to: Booth) => {
        atHome = false;
        if (!atBooth) {
          atBooth = true;
          visitBooth();
          to.visit(true);
          import('./BoothCard').then(
            (cards) => {
              BoothCard = cards.BoothCard;
              if (live && atBooth) setCounter(true);
            },
            // After a deploy the page reloads and comes back here (#346); offline, the visitor stays at the island.
            async () => {
              if (live && atBooth && !(await reloadInto(to.row.command))) leaveBooth();
            },
          );
        }
        reach();
        glideTo(to.view());
      };
      // Whatever ends it (`lib/state/booth.ts`), the camera goes to what's selected then.
      const endVisit = () => {
        if (!atBooth || $booth.get()) return false;
        atBooth = false;
        booth?.visit(false);
        setCounter(false);
        reach();
        return true;
      };
      const stopBooth = $booth.listen(() => {
        if (endVisit()) follow($selection.get());
      });
      /** Sends the ship to the selection's island, or the pod's we're inside, or home to its berth (#310). */
      const steer = (atOnce = false) => {
        const now = atOnce || $reducedMotion.get();
        adrift = false;
        coast = undefined;
        objects.ship.go(portOf(shown, $selection.get(), $insidePod.get()), now);
        // Until the next frame says whether it moves.
        sailing ||= !now;
        loop.invalidate();
      };
      /** After a change. With nothing selected the ship stays where it is, or ends the trip it's on (#386). */
      const steerOn = (atOnce = false) => {
        const value = $selection.get();
        if ($insidePod.get() !== undefined || (value && value.kind !== 'contact')) steer(atOnce);
      };
      /** Its code is loading: whatever ends steering ends this too. */
      let boarding = false;
      const leaveHelm = () => {
        signal?.skip();
        boarding = false;
        if (helm) coast = helm.stop();
        helm = undefined;
        picking.showCursor();
        steered = false;
        moored = undefined;
        $steering.set(false);
        setDock(undefined);
      };
      /** My message in the bottle (#341), from the helm beside it or from anywhere. */
      const note = bottleNote((open) => {
        reading = open;
        setNoteOpen(open);
      });
      const read = () => {
        import('./BottleNote').then(
          (notes) => {
            BottleNote = notes.BottleNote;
            if (live && inside === undefined) note.open();
          },
          // Offline or after a deploy: the bottle stays closed.
          () => undefined,
        );
      };
      const takeHelm = () => {
        if (helm || boarding || inside !== undefined || signal?.locked()) return;
        boarding = true;
        took = true;
        // The bay too: it's where the ship can go.
        Promise.all([
          import('./helm'),
          loadBay().then(async (raised) => [raised, await raised?.signal().catch(() => undefined)] as const),
        ])
          .then(([{ startHelm, pilotOf }, [raised, lost]]) => {
            if (!boarding || !live) return;
            const rise = helmRise(arrangement);
            if (raised && lost && !signal) {
              signal = lost.raiseSignal({
                bay: raised,
                objects,
                layout,
                camera,
                controls,
                canvas,
                distance: HELM_AWAY,
                rise,
                pilot: () => pilotOf(layout),
                reduced: () => $reducedMotion.get(),
                homing: () => !adrift && sailing,
                show: setWarning,
                lock: (on) => {
                  setLocked(on);
                  picking.showCursor();
                },
                wake: () => {
                  loop.invalidate();
                },
              });
              SignalWarning = lost.SignalWarning;
            }
            boarding = false;
            const backOut = atBooth;
            leaveBooth();
            stopGlide();
            due = late = undefined;
            atHome = false;
            adrift = true;
            helm = startHelm({
              canvas,
              camera,
              controls,
              layout,
              ship: objects.ship,
              risen: () => risen,
              // Without the signal its way out stays closed.
              bay: signal?.plan ?? raised?.plan,
              distance: HELM_AWAY,
              backOut,
              rise,
              reduced: () => $reducedMotion.get(),
              locked: () => signal?.locked() === true,
              lamp: {
                ship: objects.ship.group,
                world: objects.scene,
                renderer,
                palette,
              },
              boost: (on) => {
                rushing = on;
                objects.ship.rush(on);
                setBoosting(on);
              },
              dock: (name) => {
                moored = name;
                setDock(name);
              },
              docked: (name) => {
                docks++;
                leaveHelm();
                const command = objectCommand(`node:${name}`);
                if (command !== undefined) void runCommand(command, 'link');
              },
              read,
              leave: () => {
                if (!signal?.skip()) leaveHelm();
              },
              wake: () => {
                loop.invalidate();
              },
            });
            $steering.set(true);
            picking.showCursor();
            // The ship leaves the island it was at, and a phone's window would cover the buttons.
            closePanel();
          })
          // Offline, or after a deploy: the ship stays where it is.
          .catch(() => {
            boarding = false;
          });
      };
      const stopIntro = $intro.listen((what) => {
        // The card came or went: the names keep off it.
        loop.invalidate();
        if (what !== 'turn') return;
        turn?.dispose();
        turn = undefined;
        leaveHelm();
        goHome();
        // Something that opens while it loads comes first.
        const deafen = onOther(() => {
          $intro.set(undefined);
        });
        import('./turn').then(
          ({ startTurn }) => {
            deafen();
            // Asked for twice while it loaded, it starts once.
            if (!live || turn || $intro.get() !== 'turn') return;
            turn = startTurn({
              slot: canvas.parentElement?.parentElement ?? document.body,
              camera,
              layout,
              words: data.intro.islands,
              home: home(),
              upright: arrangement === 'upright',
              still: $reducedMotion.get(),
              beam: objects.pointBeam,
              expose: (by) => {
                renderer.toneMappingExposure = EXPOSURE + by;
              },
              glare: objects.sea.glare,
              done: () => {
                turn = undefined;
              },
            });
            loop.invalidate();
          },
          // Offline, or after a deploy: the harbor stays as it is.
          () => {
            deafen();
            $intro.set(undefined);
          },
        );
      });
      const stopFollow = $selection.listen((value) => {
        // A command during the arrival: its glide starts from home, not from the container.
        land();
        // A command that selects nothing with a place, the contact form too, leaves the helm, the ship, and the camera to
        // the visitor.
        if ((helm || adrift) && (!value || value.kind === 'contact')) return;
        if (value) leaveHelm();
        follow(value);
        steerOn();
      });
      // A list with nothing selected changes no selection, but it opens the details: at home, the home view is
      // worked out again with them.
      const stopLists = $panel.listen((panel) => {
        if (room) {
          room.pick(pickedPart(panel?.target));
          shadowsDue = true;
          loop.invalidate();
        }
        if (atHome && $selection.get() === undefined && !keepsCamera(panel?.target)) goHome();
      });
      const packets = createPackets(objects.scene, { clock, idle: idleClock }, palette, objects.glow, () =>
        kubectlPoint(objects.ship.at()),
      );
      const fly = (route: Route) => {
        // Inside a pod the cluster hides, and so would its packets.
        if ($reducedMotion.get() || room) return;
        packets.send(packetPlan(layout, route, kubectlPoint(objects.ship.at())));
        // The scheduler's arrow turns once when a packet reaches it (#309).
        const reaches = schedulerAt(route);
        if (reaches !== undefined) {
          const spin = schedulerSpin(reaches);
          clock.add({
            duration: spin.duration,
            ease: (t) => t,
            apply: (k) => {
              objects.spinScheduler(spin.share(k));
            },
          });
        }
        loop.invalidate();
      };
      // The stores fire on each new run or game route, never for the current one.
      const stopRuns = $lastRun.listen((run) => {
        // A game command's own selection came before this, so the camera didn't know yet (#362).
        if (run && 'result' in run.request && run.request.result.game && $selection.get())
          follow($selection.get());
        if (run) fly(routeOf(run.request, data));
      });
      const stopGameRoutes = $gameRoute.listen((next) => {
        if (next) fly(next.route);
      });
      // One kubelet at a time, only while the tab shows and the last one has landed, so none pile up.
      const beats = heartbeats(layout);
      let beat = 0;
      const beating = setInterval(() => {
        if (flight) return;
        if ($reducedMotion.get() || document.hidden || packets.count().heartbeats > 0) return;
        if (inside !== undefined) return;
        const next = beats[beat++ % beats.length];
        if (!next) return;
        packets.beat(next);
        objects.beat(next.node);
      }, HEARTBEAT.every);
      // Turned on mid-motion: packets and pulses vanish, and a glide lands where it was going.
      const stopReduced = $reducedMotion.subscribe((reduced) => {
        controls.enableDamping = !reduced && !helm;
        shadowsDue = true;
        loop.invalidate();
        if (!reduced) return;
        packets.clear();
        objects.rest();
        clock.finish();
      });
      // The pod interior (#191, the concept's dive): `exec` (its Step inside, a double click) sets the pod the
      // terminal is in. The camera glides in close, the cluster hides, the room appears, and the camera backs
      // out to see it. Leaving puts the camera just over the pod, and the selection's glide, or the one home,
      // takes it from there.
      const shadows = tier === 'high';
      const pods = new Map(layout.pods.map((pod) => [pod.slug, pod]));
      let clusterKeys = pickable(objects);
      let pickKeys: ReadonlyMap<Object3D, string> = clusterKeys;
      /** The parts and flags, which pick from around them too (#309); inside a pod there are none. */
      let smallKeys: ReadonlyMap<Object3D, string> = reachable(objects);
      const noKeys: ReadonlyMap<Object3D, string> = new Map();
      const near = () => (room === undefined && inside === undefined ? smallKeys : noKeys);
      const smallHomes = homesOf(objects);
      const homes = () => smallHomes;
      let roomCommands = new Map<string, string>();
      /** The pod the scene is inside, or stepping into; `room` is drawn once the step lands. */
      let inside: string | undefined;
      let room: Room | undefined;
      let cancelStep: (() => void) | undefined;
      /** Whether the camera shows (or glides to) the room's own view, which a resize refits. */
      let roomAtView = false;
      /** The step inside, with the room's view fitted to what the cards leave. */
      const roomView = (pod = controls.target) => {
        const { width, height } = size();
        return roomViews(
          camera.position,
          controls.target,
          pod,
          width / (height || 1),
          cardShare(),
          arrangement,
        );
      };
      /** How far back the room's own view stands. */
      const roomReach = () => {
        const { to } = roomView();
        return to.position.distanceTo(to.target);
      };
      const canEnter = (slug: string) => pods.get(slug)?.node !== undefined;
      const open = (module: RoomModule, slug: string, cut: boolean) => {
        cancelStep = undefined;
        roomAtView = true;
        room = module.buildRoom(slug, palette, shadows);
        room.pick(pickedPart($panel.get()?.target));
        objects.inside(true);
        shadowsDue = true;
        objects.scene.add(room.group);
        packets.clear();
        pickKeys = room.keys;
        const list = module.roomObjects(slug);
        roomCommands = new Map(list.map(({ key, command }) => [key, command]));
        const { items, spots } = module.roomLabels(slug, { phone });
        roomSpots = spots;
        setObjects(list);
        setRoomLabels(items);
        stopGlide();
        atHome = false;
        aim(ROOM_VIEW.ms);
        // Once the cards are measured, or the view they need is past the limit, which holds the camera closer (#376).
        Object.assign(controls, cameraLimits(roomReach()));
        const views = roomView();
        camera.position.copy(cut ? views.to.position : views.from.position);
        controls.target.copy(views.from.target);
        controls.update();
        if (!cut) glideTo(views.to, ROOM_VIEW.ms);
        loop.invalidate();
      };
      const enter = (slug: string, cut: boolean) => {
        acts = false;
        left = 0;
        leave();
        const pod = podPlace(slug);
        if (!pod) return;
        inside = slug;
        atHome = false;
        due = undefined;
        const { approach } = roomView(pod);
        const arrived = new Promise<void>((resolve) => {
          if (cut) {
            resolve();
            return;
          }
          // In closer than the orbit allows, for the step.
          controls.minDistance = 0;
          glideTo(approach, ROOM_VIEW.approach.ms);
          cancelStep = clock.add({
            duration: ROOM_VIEW.approach.ms,
            apply: (k) => {
              if (k === 1) resolve();
            },
          });
        });
        Promise.all([import('./room'), arrived])
          .then(([module]) => {
            if (live && inside === slug && !room) open(module, slug, cut);
          })
          // After a deploy the page reloads and steps inside (#346); offline, it leaves the pod again.
          .catch(async () => {
            if (await reloadInto(`kubectl exec -it ${slug} -- sh`)) return;
            if (live && inside === slug) void leavePod();
          });
      };
      const leave = () => {
        cancelStep?.();
        cancelStep = undefined;
        const slug = inside;
        inside = undefined;
        Object.assign(controls, cameraLimits());
        if (!room || slug === undefined) return;
        objects.scene.remove(room.group);
        room.dispose();
        room = undefined;
        reach();
        objects.inside(false);
        shadowsDue = true;
        pickKeys = clusterKeys;
        roomCommands = new Map();
        roomSpots = undefined;
        setObjects(rows());
        setRoomLabels(undefined);
        // Just over the pod, as the concept leaves and as near as the limits allow; the selection glides out from here.
        const pod = podPlace(slug);
        if (pod) {
          stopGlide();
          camera.position.set(pod.x, pod.y + 5.6, pod.z + 8.5);
          controls.target.copy(pod);
          controls.update();
        }
        loop.invalidate();
      };
      const stopInside = $insidePod.listen((slug) => {
        note.close();
        land();
        leaveHelm();
        steerOn();
        if (slug === inside) return;
        if (slug !== undefined) {
          enter(slug, false);
          return;
        }
        leave();
        // With nothing selected, no change follows to move the camera on (#293).
        if ($selection.get() === undefined) goHome();
      });
      let hovered: string | undefined;
      const mark = (key: string | undefined) => {
        link.focus(key);
        booth?.focus(key);
        plunger?.focus(key);
        bay?.bottle.scale.setScalar(key === BOTTLE ? 1.3 : 1);
        loop.invalidate();
      };
      let listed: string | undefined;
      const isDouble = doubleClicks();
      const picking = startPicking(
        canvas,
        camera,
        () => pickKeys,
        {
          onPick: (key, at, when, count) => {
            // A click is no drag; OrbitControls only says so after this, and the glide needs to know now.
            dragging = false;
            resumeGlide?.();
            catchUp();
            // Letting go after steering (#329), which is no click.
            if (helm?.holding()) return;
            // At the counter only what's there answers; the click that came here isn't for it yet.
            if (atBooth) {
              if (!heading) booth?.pick(key);
              return;
            }
            if (key === BOTTLE) {
              read();
              return;
            }
            if (key === 'ship') {
              takeHelm();
              return;
            }
            // A second click on a pod steps inside it (the concept's double click), as its Step inside does.
            const double = isDouble(key, when, at, count);
            const pod = double?.startsWith('pod:') ? double.slice('pod:'.length) : undefined;
            if (key === PLUNGER) {
              pushPlunger();
              return;
            }
            const command =
              pod !== undefined && canEnter(pod)
                ? `kubectl exec -it ${pod} -- sh`
                : key === undefined
                  ? undefined
                  : (roomCommands.get(key) ??
                    objectCommand(key.startsWith('booth:') ? 'service:sohan' : key));
            if (command !== undefined) void runCommand(command, 'link');
          },
          onHover: (key) => {
            hovered = key;
            if (listed === undefined) mark(key);
          },
          steers: () => helm !== undefined || signal?.locked() === true,
        },
        near,
        homes,
      );
      // The home view is fitted to the box. A resize (the window, or the terminal collapsing) refits it
      // only while the camera is home; a view the visitor or a glide chose keeps its place and just
      // takes the new shape.
      fit = (by) => {
        const { width, height } = size();
        noteFit({
          at: Math.round(performance.now()),
          by,
          width,
          height,
          room: room !== undefined,
          roomAtView,
          dragging,
        });
        if (width === 0 || height === 0) return;
        // This clears the canvas, so not before something can be drawn.
        if (compiled) renderer.setSize(width, height, false);
        // The box changed, so the picture lands in its new middle at once.
        cancelShift?.();
        aim();
        shift = aimed;
        cancelShift?.();
        const view = takeHome();
        applyShift();
        if (atHome) {
          fitted = insets;
          stopGlide();
          camera.position.copy(view.position);
          controls.target.copy(view.target);
        }
        if (room && roomAtView) {
          // The room's own view, refitted to the new box, until the visitor turns the camera.
          stopGlide();
          const { to } = roomView();
          camera.position.copy(to.position);
          controls.target.copy(to.target);
        }
        // Mid-step the camera goes in closer than the orbit allows.
        if (inside !== undefined && !room) controls.minDistance = 0;
        controls.update();
        // A pick before the next frame raycasts from here, as after a glide.
        camera.updateMatrixWorld();
        if (compiled) loop.resume();
        loop.invalidate();
      };
      fit('start');
      const begin = () => {
        if (!live) return;
        compiled = true;
        renderer.setPixelRatio(pixelRatio());
        fit?.('draw');
      };
      // Off the main thread where the browser can. A failure shows up (or not) when the scene draws.
      let compiling = false;
      let soon: ReturnType<typeof setTimeout> | undefined;
      const compile = () => {
        if (!live || compiling) return;
        compiling = true;
        const { scene, cluster } = objects;
        const parts = partsOf(scene, cluster);
        compileInParts(renderer, parts, camera, scene, () => live)
          .then(() =>
            inParts(
              drawParts(renderer, parts, camera, scene, () => live),
              settle,
            ),
          )
          .then(begin, begin);
      };
      const stopArrival = $arrival.listen((phase) => {
        if (phase === 'done') {
          land();
          // Ended before the flight came: the harbor doesn't wait for it.
          compile();
        }
        loop.invalidate();
      });
      // The container joins the scene before the shaders compile, so the first frame has it.
      if ($arrival.get() === 'loading') {
        import('./flight')
          .then(({ buildFlight, readCellPaint }) => {
            if (!live || $arrival.get() !== 'loading') return;
            flight = buildFlight({
              hull: objects.ship.hull,
              camera,
              paint: readCellPaint(canvas),
              home: () => ({ ...home(), middle: freeArea(size(), insets) }),
              box: size,
            });
            controls.enabled = false;
          })
          // Offline, or after a deploy: the harbor without the flight.
          .catch(() => {
            endArrival();
          })
          // After it, so the two don't hold the page up together (#383).
          .finally(() => {
            soon = setTimeout(compile);
          });
      } else compile();
      // The game's clones (#249) on their node's free slots, as on the 2D map: a crane sets each one where
      // `cloneSlots` puts it (#308), with a pick target, a label, and a row in the object list. One waiting for
      // room (#280) stands on its island's barge, which comes up from under the water only then (#308).
      // Ahead of the first view, so a rebuilt scene (a turned phone) can glide to a selected clone; the clones it
      // already had come back at their size.
      let shown = layout;
      let waiting = '';
      /** The islands whose barge is up. */
      let risen: ReadonlySet<string> = new Set();
      let rebuilding = true;
      const stopClones = $liveSnapshot.subscribe((snapshot) => {
        if (!snapshot) return;
        clonePlaces = cloneSlots(snapshot, clonePlaces);
        const queues = waitingOn(snapshot);
        const next = withClones(layout, clonePlaces, queues);
        const had = new Map(shown.pods.map((pod) => [pod.slug, pod]));
        const has = new Set(next.pods.map((pod) => pod.slug));
        // Pods keep the layout's own positions, so one that didn't move has the same one.
        const same = next.pods.every((pod) => had.get(pod.slug)?.position === pod.position);
        const queued = [...queues].join();
        if (same && had.size === has.size && queued === waiting) return;
        waiting = queued;
        risen = new Set(queues.keys());
        link.moor(risen, rebuilding);
        // A new map, never the same one changed: picking keeps its list of targets until the map changes.
        clusterKeys = new Map(clusterKeys);
        for (const slug of had.keys()) {
          if (has.has(slug)) continue;
          const mesh = objects.pods.get(slug);
          if (mesh) clusterKeys.delete(mesh);
          roots.delete(`pod:${slug}`);
          objects.removePod(slug);
          link.remove(slug);
        }
        for (const pod of next.pods) {
          const before = had.get(pod.slug);
          if (before && before.position !== pod.position) link.move(pod.slug, pod.position, pod.turn);
          if (pod.cloneOf === undefined || before) continue;
          const mesh = objects.addPod(pod);
          clusterKeys.set(mesh, `pod:${pod.slug}`);
          roots.set(`pod:${pod.slug}`, mesh);
          link.add(pod.slug, mesh, pod.cloneOf, !rebuilding);
        }
        const on = stacks(snapshot, clonePlaces);
        link.stack(on);
        shadowsDue = true;
        under = new Map([...on].map(([upper, lower]) => [lower, upper]));
        if (!room) pickKeys = clusterKeys;
        shown = next;
        anchors = labelSpots(next);
        // The selected one may be a clone that a crane just took to another island.
        if (!adrift) steerOn(rebuilding);
        setScene({ layout: next, phone });
        if (inside === undefined) setObjects(rows());
        loop.invalidate();
      });
      // A rebuilt scene (a turned phone) finds the ship where it belongs.
      steer(true);
      rebuilding = false;
      // The first view is the home view, which most islands are out of (#343): with something selected already (a link
      // to it, or a turned phone), the camera goes there.
      if ($selection.get()) follow($selection.get());
      // A scene rebuilt inside a pod (a turned phone, a restored context) opens its room at once.
      const already = $insidePod.get();
      if (already !== undefined) enter(already, true);
      // The list's focus wins over a hover, so the outline stays on what the keyboard is on.
      focusRef.current = (key) => {
        listed = key;
        mark(key ?? hovered);
      };
      invalidateRef.current = () => {
        loop.invalidate();
      };
      helmRef.current = {
        toggle: () => {
          if (signal?.locked()) return;
          if (helm) leaveHelm();
          else takeHelm();
        },
        read,
        push: pushPlunger,
        close: note.close,
        dock: () => helm?.dock(),
        boost: (on) => helm?.boost(on),
        look: (at) => helm?.look(at),
      };
      harborRef.current = () => ({
        helm: helm !== undefined,
        docking: helm?.docking() ?? false,
        docks,
        at: objects.ship.at(),
        boost: rushing,
        lifts: link.lifts(),
        bay: bay?.plan,
        signal: signal?.state(),
        room: room !== undefined,
        booth: atBooth,
        note: reading,
        badges: progress().badges.length,
        failing: link.state().smoking.length,
        still: $reducedMotion.get(),
      });
      setObjects(rows());
      setScene({ layout: shown, phone });
      /** Test-only: what the hook has while this scene is drawn. */
      const shows: Omit<NonNullable<typeof hook>, 'start' | 'stop' | 'memory' | 'fits'> = {};
      if (hook) {
        shows.state = link.state;
        shows.moving = () =>
          clock.active() ||
          working ||
          sailing ||
          steered ||
          settling ||
          flight !== undefined ||
          turn !== undefined;
        shows.gliding = () => heading !== undefined || settling || due !== undefined;
        shows.packets = packets.count;
        shows.ship = objects.ship.at;
        shows.steering = () => helm !== undefined;
        shows.bay = () => (clock.active() ? undefined : bay?.plan);
        shows.signal = () => signal?.test;
        shows.landmarks = () => landmarks !== undefined && !clock.active();
        shows.booth = () => (booth && !clock.active() ? (atBooth ? 'here' : 'there') : undefined);
        shows.plunger = () =>
          plunger && !clock.active()
            ? { ...plunger.at(), stretch: plunger.stretch(), covers: plunger.covers() }
            : undefined;
        shows.heading = objects.ship.heading;
        shows.mooring = () => {
          const [pier, box] = [pierPoint(), canvas.getBoundingClientRect()];
          return pier && { x: box.left + pier.x, y: box.top + pier.y };
        };
        shows.moorAt = (x, y) => {
          const box = canvas.getBoundingClientRect();
          pierAt = { x: x - box.left, y: y - box.top };
          placeDock();
        };
        shows.frames = () => ({ ...renderer.info.render, drawn: frames });
        shows.room = () => (room ? inside : undefined);
        shows.screen = (key) => {
          // A node's yard: its crane and pier would put the middle of the whole island beside it.
          const root =
            objects.outlines.get(key.replace('node:', '')) ??
            roots.get(key) ??
            [...pickKeys].find(([, k]) => k === key)?.[0];
          if (!root) return undefined;
          // What's drawn of it: not the light a lighthouse gives off.
          const { x, y } = onScreen(targetBox(root).getCenter(new Vector3()));
          const box = canvas.getBoundingClientRect();
          return { x: box.left + x, y: box.top + y };
        };
        const pickAt = createPicker(camera, () => pickKeys, near, homes);
        shows.pick = (x, y) => pickAt(x, y, canvas.getBoundingClientRect());
        shows.camera = () => {
          const offset = camera.position.clone().sub(controls.target);
          const { minDistance, maxDistance, maxPolarAngle } = controls;
          return {
            distance: offset.length(),
            polar: offset.angleTo(camera.up),
            position: camera.position.toArray(),
            target: controls.target.toArray(),
            limits: { minDistance, maxDistance, maxPolarAngle },
          };
        };
        Object.assign(hook, shows);
      }
      stop = (freed) => {
        // A turned phone starts away from the booth.
        if (atBooth) leaveBooth();
        live = false;
        coming = undefined;
        fit = undefined;
        focusRef.current = undefined;
        invalidateRef.current = undefined;
        helmRef.current = undefined;
        harborRef.current = undefined;
        leaveHelm();
        setObjects([]);
        setScene(undefined);
        picking.stop();
        stopInside();
        cancelStep?.();
        room?.dispose();
        setRoomLabels(undefined);
        stopFollow();
        stopIntro();
        turn?.dispose();
        stopBooth();
        stopLists();
        stopHome();
        stopReduced();
        stopRuns();
        stopGameRoutes();
        stopClones();
        clearInterval(beating);
        stopArrival();
        flight?.dispose();
        packets.dispose();
        stopGlide();
        cancelShift?.();
        onCards = undefined;
        controls.removeEventListener('change', moved);
        controls.removeEventListener('change', reach);
        controls.removeEventListener('start', dragStart);
        controls.removeEventListener('end', dragEnd);
        controls.dispose();
        clearTimeout(soon);
        clearTimeout(doors);
        loop.dispose();
        link.stop();
        note.close();
        signal?.dispose();
        bay?.dispose();
        bay = undefined;
        landmarks?.dispose();
        landmarks = undefined;
        booth?.dispose();
        booth = undefined;
        plunger?.dispose();
        plunger = undefined;
        setGroups([]);
        objects.dispose();
        for (const name of Object.keys(shows) as (keyof typeof shows)[]) delete hook?.[name];
        if (freed) hook?.memory.push({ baseline, drawn, freed: { ...renderer.info.memory } });
      };
    };
    /** Goes up with each start, and whenever one that's still being built has to stop. */
    let starts = 0;
    const tryStart = async (data: ClusterSnapshot) => {
      const mine = ++starts;
      try {
        const layout = sceneLayout(data);
        const palette = readPalette(canvas);
        const tier = pickTier(renderer.capabilities, sceneScreen().phone);
        const objects = await inParts(buildScene(layout, tier, palette));
        // Nothing of it was drawn, so the GPU has nothing to free.
        if (mine !== starts) return;
        // A scene that's shown now stays until the next one is built, or the harbor would blink.
        stop?.(false);
        stop = undefined;
        start(data, layout, tier, palette, objects);
      } catch {
        if (mine === starts) onError();
      }
    };

    // A lost context (the GPU reset, out of memory) would leave a dead canvas: hand the stage to the map
    // and stop drawing. preventDefault tells the browser we can restore, so it may give the context back.
    const lost = (event: Event) => {
      event.preventDefault();
      contextLost = true;
      starts++;
      // The map has no booth.
      leaveBooth();
      stop?.(false);
      stop = undefined;
      onLost();
    };
    // three.js rebuilds its own state first (its listener was added before ours); we rebuild the scene.
    const restored = () => {
      contextLost = false;
      if (snapshot) void tryStart(snapshot);
    };
    // Another arrangement, or other graphics: a new scene, with the same selection from the stores.
    const stopScreen = watchScreen(() => {
      if (!snapshot || contextLost) return;
      void tryStart(snapshot);
    });
    canvas.addEventListener('webglcontextlost', lost);
    canvas.addEventListener('webglcontextrestored', restored);

    // The cluster comes from the snapshot the terminal loads; until it's there, the map stays.
    // (subscribe calls back at once with the current state.)
    const unsubscribe = $snapshot.subscribe((state) => {
      if (snapshot || state.status !== 'ready') return;
      snapshot = state.data;
      if (!contextLost) void tryStart(state.data);
    });

    return () => {
      starts++;
      unsubscribe();
      stopScreen();
      canvas.removeEventListener('webglcontextlost', lost);
      canvas.removeEventListener('webglcontextrestored', restored);
      observer.disconnect();
      cardsObserver.disconnect();
      stop?.(true);
      renderer.dispose();
      renderer.forceContextLoss();
    };
  }, [onReady, onLost, onError, onSlow]);

  return (
    <>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        data-harbor-cursor
        className="block h-full w-full in-data-[renderer=svg]:invisible"
      />
      {/* On upright phones the ground fades out under my name, instead of ending at a line. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 hidden h-8 bg-linear-to-b from-(--scene-bg) to-transparent upright:block"
      />
      {/* On phones the open details window covers that corner. */}
      {scene && (
        <div
          data-helm
          className={`${CORNER} pointer-events-none *:pointer-events-auto in-data-[renderer=svg]:hidden ${panelOpen ? 'phone:hidden' : ''} ${counter || noteOpen ? 'phone:top-3 phone:bottom-auto' : ''} ${noteOpen ? 'phone:[@media(max-height:600px)]:hidden' : ''}`}
        >
          <HelmCorner
            steering={steering && !locked}
            dock={dock}
            boosting={boosting}
            onBoost={(on) => helmRef.current?.boost(on)}
            onLook={(at) => helmRef.current?.look(at)}
          />
        </div>
      )}
      {scene && in3d && (
        <>
          {helmSlot &&
            insidePod === undefined &&
            createPortal(
              <HelmButtons
                ref={leaveRef}
                steering={steering}
                locked={locked}
                onHelm={() => helmRef.current?.toggle()}
              />,
              helmSlot,
            )}
          {viewSlot &&
            createPortal(
              <>
                {(paused || !reduced) && <PauseButton />}
                <SoundButton read={readHarbor} />
              </>,
              viewSlot,
            )}
        </>
      )}
      {warning && SignalWarning && scene && <SignalWarning {...warning} />}
      {counter && BoothCard && (
        <div className="contents in-data-[renderer=svg]:hidden">
          <BoothCard />
        </div>
      )}
      {noteOpen && BottleNote && scene && (
        <div className="contents in-data-[renderer=svg]:hidden">
          <BottleNote onClose={closeNote} />
        </div>
      )}
      {dock !== undefined && scene && !(noteOpen && dock === BOTTLE) && (
        <DockPrompt
          // A new pier gets a new one, which comes in there.
          key={dock}
          ref={mooringRef}
          dock={dock}
          onDock={() => helmRef.current?.dock()}
          onGone={toLeave}
          className={`in-data-[renderer=svg]:hidden ${panelOpen ? 'phone:hidden' : ''}`}
        />
      )}
      {labels.length > 0 && (
        <div className={`contents in-data-[renderer=svg]:hidden ${counter ? 'invisible' : ''}`}>
          <Labels items={labels} ref={labelsRef} onLayout={onLabelsLayout} />
        </div>
      )}
      {objects.length > 0 && (
        // On desk it starts under the header over the scene (`--header`, #305).
        <div
          ref={topRef}
          className="pointer-events-none absolute inset-x-3 top-3 z-dock in-data-[renderer=svg]:hidden desk:top-[calc(var(--header,7rem)+0.75rem)] desk:right-[max(1.5rem,var(--details-cover,0px))] desk:left-6"
        >
          <ObjectList
            objects={objects}
            phases={Object.fromEntries(Object.entries(game.pods).map(([slug, pod]) => [slug, pod.phase]))}
            onFocus={(key) => focusRef.current?.(key)}
            onRun={(command, key) => {
              if (command === BOTTLE) helmRef.current?.read();
              else if (key === PLUNGER) helmRef.current?.push();
              else void runCommand(command, 'link');
            }}
          />
          {stepInto !== undefined && (
            <button
              type="button"
              data-step-inside
              data-cursor="doors"
              onClick={(event) => {
                // A click with no pointer: the keyboard's.
                focusRoomRef.current = event.detail === 0;
                void runCommand(`kubectl exec -it ${stepInto} -- sh`, 'link');
              }}
              className={`absolute z-dock ${SCENE_BUTTON} pointer-events-auto top-0 right-0 phone:landscape:right-auto`}
            >
              Step inside {stepInto}
            </button>
          )}
        </div>
      )}
    </>
  );
}
