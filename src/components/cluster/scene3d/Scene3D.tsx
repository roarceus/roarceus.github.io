import { useStore } from '@nanostores/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Box3, PCFShadowMap, PerspectiveCamera, Vector3, WebGLRenderer } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

import { button } from '@/components/ui/recipes';
import type { ClusterSnapshot } from '@/lib/content/snapshot';
import { crumbs } from '@/lib/scene/crumbs';
import { sceneLayout, type SceneLayout, type Vec3 } from '@/lib/scene/layout';
import { createClock } from '@/lib/scene/motion';
import { objectCommand, sceneObjects, type SceneObject } from '@/lib/scene/objects';
import { HEARTBEAT, heartbeats, packetPlan } from '@/lib/scene/packets';
import { $reducedMotion } from '@/lib/state/motion';
import { $panel, keepsCamera } from '@/lib/state/panel';
import { $lastRun, runCommand } from '@/lib/state/run';
import { $selection } from '@/lib/state/selection';
import { $snapshot } from '@/lib/state/snapshot-loader';

import { connectScene } from './adapter';
import { buildScene, pickTier } from './build';
import { boundPan, cameraLimits, fitCamera, fitTarget, focusView } from './camera';
import { Crumbs } from './Crumbs';
import { Labels, type LabelItem, type LabelsHandle } from './Labels';
import { startLoop } from './loop';
import { glideCamera } from './motion';
import { ObjectList } from './ObjectList';
import { createPackets, viewBottom } from './packets';
import { readPalette } from './palette';
import { pickable, startPicking } from './pick';

import type { SceneProps } from './types';

/** The concept's fog ran from about 1.1 to 2 times the camera distance: the far ground fades out. */
const FOG = { near: 1.1, far: 2 };

/**
 * The 3D scene island (stage-4 Tasks 7 and 7b, ADR 0006): draws the cluster from the content snapshot,
 * connects it to the stores through the adapter, and reports ready after the first frame, which hides
 * the 2D map. Renders on demand (a resize, a selection, a filter). The canvas is decorative: the panel
 * and the terminal carry everything (design doc §12). A lost context hands the stage to the map; a
 * restore rebuilds the scene and reports ready again. Cleanup frees every geometry, material, and the
 * renderer, and is safe under a StrictMode double mount.
 *
 * Picking, the keyboard list, and Home (Task 8a): a click on an object runs its command (selection then
 * comes back through the stores, like a typed command), a click on empty ground or Home goes back to the
 * home view and the about panel (#143), and the camera orbits within limits that keep it above the ground and near the cluster.
 *
 * Labels and breadcrumbs (Task 8b): every drawn frame places the labels (node names always, the
 * selection, focus, and hover too), kept off each other and off the overlays; the crumbs follow the
 * selection and run their commands.
 *
 * Motion (4c): a new selection glides the camera to its object, and Home or empty ground glides back
 * (a drag takes over). The loop keeps drawing only while the motion clock runs; reduced motion cuts.
 * Every command run sends a packet: a describe's from the object it names to the apiserver and etcd
 * and back, then the object pulses; anything else from the bottom of the view (toward the terminal).
 * Live kubelets send heartbeats every 5 s. Reduced motion sends none and drops any in flight.
 */

/** Node labels sit this high, like the layout's anchors under each platform. */
const LABEL_HEIGHT = 1.2;

/** Overlays the labels stay off: the crumbs, the open object list, Home, and the stage's legend. */
const OVERLAYS = 'nav, [role="toolbar"], [data-home]';

/** Layout label ids are `kind/id`; object keys are `kind:id`. */
const labelKey = (id: string) => id.replace('/', ':');

/** The floating label's second line (4c): a pod's phase and where it runs. */
const podDetail = ({ phase, node }: SceneLayout['pods'][number]) =>
  node === undefined ? `${phase}, unscheduled` : `${phase} on ${node}`;

function labelItems(layout: SceneLayout): LabelItem[] {
  const cordoned = new Set(layout.nodes.filter((node) => node.cordoned).map((node) => `node:${node.name}`));
  const pods = new Map(layout.pods.map((pod) => [`pod:${pod.slug}`, pod]));
  return layout.labels.map(({ id, text, priority }) => {
    const key = labelKey(id);
    const pod = pods.get(key);
    return {
      key,
      text,
      note: cordoned.has(key) ? 'SchedulingDisabled' : undefined,
      prefix: pod ? 'pod/' : undefined,
      detail: pod ? podDetail(pod) : undefined,
      always: priority <= 1,
    };
  });
}
export default function Scene3D({ onReady, onLost, onError }: SceneProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  /** The drawn scene's objects for the keyboard list; empty while nothing is drawn. */
  const [objects, setObjects] = useState<readonly SceneObject[]>([]);
  /** The drawn scene's layout, for the labels and crumbs. */
  const [scene, setScene] = useState<{ layout: SceneLayout }>();
  const selection = useStore($selection);
  const focusRef = useRef<(key: string | undefined) => void>(undefined);
  /** The camera's home view (the crumb, which runs `cluster-info` itself). */
  const homeRef = useRef<() => void>(undefined);
  /** Home: the home view and the about panel. */
  const aboutRef = useRef<() => void>(undefined);
  const invalidateRef = useRef<() => void>(undefined);
  const labelsRef = useRef<LabelsHandle>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const labels = useMemo(() => (scene ? labelItems(scene.layout) : []), [scene]);
  const trail = useMemo(() => (scene ? crumbs(selection, scene.layout) : []), [scene, selection]);
  const onLabelsLayout = useCallback(() => invalidateRef.current?.(), []);

  // The labels stay off the overlays, so a frame follows when one changes size: the crumbs grow with
  // a deeper selection (after the frame that showed it), and the list opens into a strip.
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
    // Capped at 2 (design doc §10): sharper than that costs GPU time nobody sees.
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    const tier = pickTier(renderer.capabilities);
    renderer.shadowMap.enabled = tier === 'high';
    renderer.shadowMap.type = PCFShadowMap;
    const hook = window.__scene3d;
    const baseline = { ...renderer.info.memory };
    const camera = new PerspectiveCamera();
    let snapshot: ClusterSnapshot | undefined;
    // While the context is lost nothing starts: a draw would report ready over a dead canvas.
    let contextLost = false;
    let stop: ((freed: boolean) => void) | undefined;
    let fit: (() => void) | undefined;
    const observer = new ResizeObserver(() => fit?.());
    observer.observe(canvas);

    const start = (data: ClusterSnapshot) => {
      const palette = readPalette(canvas);
      const layout = sceneLayout(data);
      const objects = buildScene(layout, tier, palette);
      let ready = false;
      let drawn = baseline;
      // A node name goes under its platform, else over its middle, else past its far edge (at 1024x700
      // a low platform's front spot is under the legend). The middle comes before the far edge, which
      // can sit beside the next platform and read as its name.
      const anchors = new Map<string, Vec3[]>(
        layout.labels.map((label) => [labelKey(label.id), [label.anchor]]),
      );
      for (const node of layout.nodes) {
        const [x, , z] = node.position;
        anchors
          .get(`node:${node.name}`)
          ?.push([x, LABEL_HEIGHT, z], [x, LABEL_HEIGHT, z - node.radius - 0.4]);
      }
      const point = new Vector3();
      const legend = canvas.closest('section')?.querySelector('[data-scene-legend]');
      // Reads every rect first, then the label layer writes: one layout per frame.
      const placeLabels = () => {
        const handle = labelsRef.current;
        if (!handle) return;
        const box = canvas.getBoundingClientRect();
        const overlays = [...(topRef.current?.querySelectorAll(OVERLAYS) ?? []), ...(legend ? [legend] : [])];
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
        const { selected, focused } = link.state();
        handle.update({
          width: box.width,
          height: box.height,
          project: (key) =>
            anchors.get(key)?.map((anchor) => {
              point.set(...anchor).project(camera);
              return {
                x: ((point.x + 1) / 2) * box.width,
                y: ((1 - point.y) / 2) * box.height,
                // Past the far plane or behind the camera.
                front: point.z < 1,
              };
            }),
          selected,
          focused,
          reserved,
        });
      };
      const clock = createClock({ reduced: () => $reducedMotion.get() });
      // Paused until the first fit, so the first frame (which hides the map) is never unframed.
      const loop = startLoop((now) => {
        const moving = clock.step(now);
        renderer.render(objects.scene, camera);
        placeLabels();
        if (!ready) {
          ready = true;
          drawn = { ...renderer.info.memory };
          onReady();
        }
        return moving;
      });
      loop.pause();
      const link = connectScene(objects, {
        palette,
        podSkills: new Map(
          data.projects.map((project) => [project.slug, project.tech.map((skill) => skill.toLowerCase())]),
        ),
        invalidate: () => {
          loop.invalidate();
        },
      });
      // No damping: the camera moves only while the pointer does, so frames stay on demand.
      const controls = new OrbitControls(camera, canvas);
      // Pans slide along the ground: screen-space panning would push the target up, and boundPan
      // would throw that away.
      controls.screenSpacePanning = false;
      const moved = () => {
        // A pan past the cluster's edge is pulled back; update() reports the change again, in bounds.
        if (boundPan(controls.target, camera.position, objects.extent)) controls.update();
        loop.invalidate();
      };
      controls.addEventListener('change', moved);
      // The camera glide (4c): from wherever the camera is to a new view; a drag takes over.
      let homeDistance = 0;
      let cancelGlide: (() => void) | undefined;
      let dragging = false;
      /** Whether the camera is on (or gliding to) the home view, which a resize refits. */
      let atHome = true;
      /** Where a running glide ends: packets leave from the bottom of that view. */
      let heading: { position: Vector3; target: Vector3 } | undefined;
      const stopGlide = () => {
        cancelGlide?.();
        cancelGlide = undefined;
        heading = undefined;
      };
      const dragStart = () => {
        dragging = true;
        atHome = false;
        stopGlide();
      };
      const dragEnd = () => {
        dragging = false;
      };
      controls.addEventListener('start', dragStart);
      controls.addEventListener('end', dragEnd);
      const glideTo = (to: { position: Vector3; target: Vector3 }) => {
        stopGlide();
        // The visitor's hand wins: a selection made mid-drag leaves the camera to them.
        if (dragging) return;
        // Ends inside the cluster's ground, so the pan bound never fights the glide.
        boundPan(to.target, to.position, objects.extent);
        const from = { position: camera.position.clone(), target: controls.target.clone() };
        heading = { position: to.position.clone(), target: to.target.clone() };
        cancelGlide = glideCamera(clock, from, to, (position, target) => {
          camera.position.copy(position);
          controls.target.copy(target);
          controls.update();
          if (position.equals(to.position)) heading = undefined;
          // A pick before the next frame (right after a cut) raycasts from where the camera is now.
          camera.updateMatrixWorld();
        });
        loop.invalidate();
      };
      const goHome = () => {
        const { clientWidth: width, clientHeight: height } = canvas;
        if (width === 0 || height === 0) return;
        const probe = new PerspectiveCamera();
        fitCamera(probe, objects.extent, width / height);
        atHome = true;
        glideTo({ position: probe.position, target: fitTarget(objects.extent) });
      };
      // Home and empty ground (#143): the camera goes home and, if something is selected, the panel goes
      // back to the about view through `cluster-info`, so the terminal and the URL say so too.
      const showAbout = () => {
        if ($selection.get() !== undefined || $panel.get() !== undefined) {
          void runCommand('kubectl cluster-info', 'link');
        }
        if (!atHome) goHome();
      };
      const roots = new Map([...pickable(objects)].map(([object, key]) => [key, object]));
      const center = new Vector3();
      // A selection after the start glides to its object; the first view stays the home view.
      const stopFollow = $selection.listen((value) => {
        // Cleared: home, unless Home or the crumb already started that glide, or the panel's list
        // keeps the camera (`top skills`, inventory §1).
        if (value === undefined) {
          if (!atHome && !keepsCamera($panel.get()?.target)) goHome();
          return;
        }
        const root = roots.get(`${value.kind}:${value.name}`);
        if (!root || homeDistance === 0) return;
        new Box3().setFromObject(root).getCenter(center);
        atHome = false;
        glideTo(focusView(camera.position, controls.target, center, homeDistance, value.kind));
      });
      const packets = createPackets(objects.scene, clock, { color: palette.packet, roots });
      // One packet per command run (the store fires on each new run, never for the current one).
      const stopRuns = $lastRun.listen((run) => {
        if (!run || $reducedMotion.get()) return;
        // A command with no target leaves from the bottom of the view (toward the terminal); with a
        // glide running, the view it ends on.
        let view: PerspectiveCamera = camera;
        if (heading) {
          view = camera.clone();
          view.position.copy(heading.position);
          view.lookAt(heading.target);
          view.updateMatrixWorld();
        }
        packets.send(packetPlan(layout, run.target, viewBottom(view)));
        loop.invalidate();
      });
      // A round only while the tab shows and the last one has landed, so none pile up while hidden.
      const beating = setInterval(() => {
        if ($reducedMotion.get() || document.hidden || packets.count().heartbeats > 0) return;
        packets.beat(heartbeats(layout));
        loop.invalidate();
      }, HEARTBEAT.every);
      // Turned on mid-motion: packets and pulses vanish, and a glide lands where it was going.
      const stopReduced = $reducedMotion.subscribe((reduced) => {
        if (!reduced) return;
        packets.clear();
        clock.finish();
        loop.invalidate();
      });
      let hovered: string | undefined;
      let listed: string | undefined;
      const stopPicking = startPicking(canvas, camera, objects, {
        onPick: (key) => {
          const command = key === undefined ? undefined : objectCommand(key);
          if (command !== undefined) void runCommand(command, 'link');
          else showAbout();
        },
        onHover: (key) => {
          hovered = key;
          if (listed === undefined) link.focus(key);
        },
      });
      // The home view is fitted to the box. A resize (the window, or the terminal collapsing) refits it
      // only while the camera is home; a view the visitor or a glide chose keeps its place and just
      // takes the new shape.
      fit = () => {
        const { clientWidth: width, clientHeight: height } = canvas;
        if (width === 0 || height === 0) return;
        renderer.setSize(width, height, false);
        const aspect = width / height;
        const home = atHome ? camera : new PerspectiveCamera();
        const distance = fitCamera(home, objects.extent, aspect);
        homeDistance = distance;
        if (atHome) {
          stopGlide();
          controls.target.copy(fitTarget(objects.extent));
        } else {
          camera.aspect = aspect;
          camera.near = home.near;
          camera.far = home.far;
          camera.updateProjectionMatrix();
        }
        if (objects.scene.fog && 'near' in objects.scene.fog) {
          objects.scene.fog.near = distance * FOG.near;
          objects.scene.fog.far = distance * FOG.far;
        }
        Object.assign(controls, cameraLimits(distance));
        controls.update();
        loop.resume();
        loop.invalidate();
      };
      fit();
      // The list's focus wins over a hover, so the outline stays on what the keyboard is on.
      focusRef.current = (key) => {
        listed = key;
        link.focus(key ?? hovered);
      };
      homeRef.current = goHome;
      aboutRef.current = showAbout;
      invalidateRef.current = () => {
        loop.invalidate();
      };
      setObjects(sceneObjects(layout));
      setScene({ layout });
      if (hook) {
        hook.state = link.state;
        hook.moving = clock.active;
        hook.packets = packets.count;
        hook.screen = (key) => {
          const root = roots.get(key);
          if (!root) return undefined;
          const point = new Box3().setFromObject(root).getCenter(new Vector3()).project(camera);
          const box = canvas.getBoundingClientRect();
          return {
            x: box.left + ((point.x + 1) / 2) * box.width,
            y: box.top + ((1 - point.y) / 2) * box.height,
          };
        };
        hook.camera = () => {
          const offset = camera.position.clone().sub(controls.target);
          return {
            distance: offset.length(),
            polar: Math.acos(offset.y / offset.length()),
            position: camera.position.toArray(),
            target: controls.target.toArray(),
            limits: {
              minDistance: controls.minDistance,
              maxDistance: controls.maxDistance,
              maxPolarAngle: controls.maxPolarAngle,
            },
          };
        };
      }
      stop = (freed) => {
        fit = undefined;
        focusRef.current = undefined;
        homeRef.current = undefined;
        aboutRef.current = undefined;
        invalidateRef.current = undefined;
        setObjects([]);
        setScene(undefined);
        stopPicking();
        stopFollow();
        stopReduced();
        stopRuns();
        clearInterval(beating);
        packets.dispose();
        stopGlide();
        controls.removeEventListener('change', moved);
        controls.removeEventListener('start', dragStart);
        controls.removeEventListener('end', dragEnd);
        controls.dispose();
        loop.dispose();
        link.stop();
        objects.dispose();
        if (hook) {
          delete hook.state;
          delete hook.screen;
          delete hook.camera;
          delete hook.moving;
          delete hook.packets;
        }
        if (freed) hook?.memory.push({ baseline, drawn, freed: { ...renderer.info.memory } });
      };
    };
    const tryStart = (data: ClusterSnapshot) => {
      try {
        start(data);
      } catch {
        onError();
      }
    };

    // A lost context (the GPU reset, out of memory) would leave a dead canvas: hand the stage to the map
    // and stop drawing. preventDefault tells the browser we can restore, so it may give the context back.
    const lost = (event: Event) => {
      event.preventDefault();
      contextLost = true;
      stop?.(false);
      stop = undefined;
      onLost();
    };
    // three.js rebuilds its own state first (its listener was added before ours); we rebuild the scene.
    const restored = () => {
      contextLost = false;
      stop?.(false);
      stop = undefined;
      if (snapshot) tryStart(snapshot);
    };
    canvas.addEventListener('webglcontextlost', lost);
    canvas.addEventListener('webglcontextrestored', restored);

    // The cluster comes from the snapshot the terminal loads; until it's there, the map stays.
    // (subscribe calls back at once with the current state.)
    const unsubscribe = $snapshot.subscribe((state) => {
      if (snapshot || state.status !== 'ready') return;
      snapshot = state.data;
      if (!contextLost) tryStart(state.data);
    });

    return () => {
      unsubscribe();
      canvas.removeEventListener('webglcontextlost', lost);
      canvas.removeEventListener('webglcontextrestored', restored);
      observer.disconnect();
      stop?.(true);
      renderer.dispose();
      renderer.forceContextLoss();
    };
  }, [onReady, onLost, onError]);

  return (
    <>
      <canvas ref={canvasRef} aria-hidden="true" className="block h-full w-full" />
      {labels.length > 0 && (
        <div className="contents in-data-[renderer=svg]:hidden">
          <Labels items={labels} ref={labelsRef} onLayout={onLabelsLayout} />
        </div>
      )}
      {objects.length > 0 && (
        // Top of the scene: the crumbs on the left (the list covers them while it has focus) and Home
        // on the right. The notice takes the top left only in 2D, where this hides; the legend floats
        // over the bottom left.
        <div
          ref={topRef}
          className="pointer-events-none absolute inset-x-3 top-3 flex items-start justify-end gap-2 in-data-[renderer=svg]:hidden"
        >
          <div className="relative min-w-0 flex-1">
            <Crumbs
              items={trail}
              onRun={(command) => void runCommand(command, 'link')}
              onHome={() => homeRef.current?.()}
            />
            {/* The open list covers the crumbs; both stay in the tab order, crumbs first. */}
            <div className="absolute inset-x-0 top-0">
              <ObjectList
                objects={objects}
                onFocus={(key) => focusRef.current?.(key)}
                onRun={(command) => void runCommand(command, 'link')}
              />
            </div>
          </div>
          <button
            type="button"
            data-home
            aria-label="Reset camera to the home view"
            className={`${button('secondary')} pointer-events-auto shrink-0 bg-surface-1`}
            onClick={() => aboutRef.current?.()}
          >
            Home
          </button>
        </div>
      )}
    </>
  );
}
