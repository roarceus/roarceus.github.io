import { memo, useEffect, useImperativeHandle, useRef, type Ref } from 'react';

import { declutter, type LabelCandidate, type Rect, type Spot } from '@/lib/scene/declutter';
import type { LabelItem } from '@/lib/scene/labels';

/** One drawn frame, as the label layer needs it. */
export interface LabelFrame {
  width: number;
  height: number;
  /** Where a label may go on screen, best first, in pixels from the scene box's top left. */
  project: (key: string) => readonly Spot[] | undefined;
  selected: string | undefined;
  /** The keyboard list's focus, or the pointer's hover. */
  focused: string | undefined;
  /** Overlays the labels stay off (the open object list, the crumbs, the legend), in the box's pixels. */
  reserved: readonly Rect[];
}

export interface LabelsHandle {
  update: (frame: LabelFrame) => void;
}

interface Props {
  items: readonly LabelItem[];
  ref: Ref<LabelsHandle>;
  /** The spans are in the page, or the fonts finished loading: a frame should place them. */
  onLayout?: () => void;
}

/** The concept's .tag looks (inventory §4). A selected pod's label is the floating one instead. */
const TONES: Record<LabelItem['tone'], string> = {
  node: 'border-border-strong text-panel text-text',
  cordoned: 'border-dashed border-border-strong text-panel text-text-muted',
  component: 'border-(--scene-tag-component) text-label text-text',
  certificate: 'border-(--scene-tag-gold) text-tag text-gold',
  achievement: 'border-(--scene-tag-gold) text-tag text-gold',
  you: 'border-transparent text-label text-accent-soft [text-shadow:0_0_5px_var(--bg),0_0_3px_var(--bg)]',
  group: 'border-accent text-panel text-accent-soft',
  cfg: 'border-(--scene-tag-cfg) text-label text-cfg',
  sec: 'border-(--scene-tag-sec) text-label text-sec',
  svc: 'border-border-strong text-label text-(--scene-packet)',
  evt: 'border-border-strong text-label text-text-muted',
  pod: 'border-border-strong text-label text-text data-[look=selected]:rounded-md data-[look=selected]:border-accent data-[look=selected]:bg-surface-2 data-[look=selected]:px-2.5 data-[look=selected]:py-1.5 data-[look=selected]:text-panel data-[look=selected]:font-normal data-[look=selected]:text-accent-soft',
};

const PHASES: Record<NonNullable<LabelItem['phase']>, string> = {
  Running: 'text-status-running',
  Completed: 'text-status-completed',
  Pending: 'text-status-pending',
  ContainerCreating: 'text-status-pending',
  Terminating: 'text-status-failed',
  CrashLoopBackOff: 'text-status-failed',
};

/** Room between the floating label and its pod, for the pointer. */
const POINTER = 10;

/**
 * The scene's label layer (stage-4 design doc §9): HTML over the canvas, rendered once per scene.
 * Each drawn frame calls `update`, which projects the anchors, runs the declutter pass, and writes
 * positions and visibility straight to the spans, so a frame never re-renders React. Decorative like
 * the canvas: the object list and the panel carry the same names. Every label but the ship's sits on
 * the scene's background at 85%, so even the muted note keeps AA contrast over a lit platform.
 */
export const Labels = memo(function Labels({ items, ref, onLayout }: Props) {
  const spansRef = useRef(new Map<string, HTMLSpanElement>());
  const sizesRef = useRef(new Map<string, { width: number; height: number }>());
  const layerRef = useRef<HTMLDivElement>(null);

  /** Measured per look: the selected one is bigger when it shows the floating label's lines. */
  const size = (key: string, span: HTMLSpanElement) => {
    const known = sizesRef.current.get(key);
    if (known) return known;
    // Every look has the same border and padding, so one measure holds; a span not laid out yet
    // (fonts still loading, the stage still in 2D) measures 0 and is tried again next frame.
    const measured = { width: span.offsetWidth, height: span.offsetHeight };
    if (measured.width > 0) sizesRef.current.set(key, measured);
    return measured;
  };

  useEffect(() => {
    let live = true;
    // The layer is display: none until the stage flips to 3D, which happens after the first frame:
    // a frame once it has a size (and on every resize) places the labels.
    const layer = layerRef.current;
    const observer = new ResizeObserver(() => onLayout?.());
    if (layer) observer.observe(layer);
    // Sizes measured in a fallback font are stale once the mono font arrives.
    if ('fonts' in document) {
      void document.fonts.ready.then(() => {
        if (!live) return;
        sizesRef.current.clear();
        onLayout?.();
      });
    }
    return () => {
      live = false;
      observer.disconnect();
    };
  }, [items, onLayout]);

  useImperativeHandle(
    ref,
    () => ({
      update: ({ width, height, project, selected, focused, reserved }) => {
        const candidates: LabelCandidate[] = [];
        for (const item of items) {
          const isSelected = item.key === selected;
          const isFocused = item.key === focused;
          if (item.rank === undefined && !isSelected && !isFocused) continue;
          const span = spansRef.current.get(item.key);
          const spots = project(item.key);
          if (!span || !spots) continue;
          const look = isSelected ? 'selected' : isFocused ? 'focused' : 'plain';
          // The look goes on before the measure (only when it changes), so a new selection's label
          // is measured with its extra lines.
          if (span.dataset.look !== look) span.dataset.look = look;
          const measured = size(`${item.key}/${look === 'selected' ? 'selected' : 'plain'}`, span);
          if (measured.width === 0) continue;
          candidates.push({
            id: item.key,
            // The selection, then focus or hover, both always kept (the open list would otherwise hide
            // the tag of the object the keyboard is on); then the items' own order.
            rank: isSelected ? 0 : isFocused ? 1 : 1 + (item.rank ?? 0),
            keep: isSelected || isFocused,
            spots,
            width: measured.width,
            height: measured.height + (isSelected && item.phase ? POINTER : 0),
          });
        }
        const shown = declutter(candidates, { width, height }, reserved);
        for (const [key, span] of spansRef.current) {
          const place = shown.get(key);
          if (!place) {
            span.dataset.hidden = '';
            continue;
          }
          delete span.dataset.hidden;
          // Moved off its pod's spot, the floating label has nothing under it to point at.
          const wanted = candidates.find((one) => one.id === key);
          const spot = wanted?.spots[0];
          const moved =
            wanted !== undefined &&
            spot !== undefined &&
            (Math.abs(place.left + wanted.width / 2 - spot.x) > 1 ||
              Math.abs(place.top + wanted.height - spot.y) > 1);
          span.toggleAttribute('data-moved', moved);
          span.dataset.look = key === selected ? 'selected' : key === focused ? 'focused' : 'plain';
          span.style.transform = `translate(${String(Math.round(place.left))}px, ${String(Math.round(place.top))}px)`;
        }
      },
    }),
    [items],
  );

  return (
    <div
      ref={layerRef}
      aria-hidden="true"
      // Over the header's fade (z-1, ClusterStage).
      className="pointer-events-none absolute inset-0 z-2 overflow-hidden opacity-[calc(1-var(--storm,0))]"
      data-scene-labels
    >
      {items.map((item) => (
        <span
          key={item.key}
          ref={(element) => {
            if (element) spansRef.current.set(item.key, element);
            else spansRef.current.delete(item.key);
          }}
          data-label={item.key}
          data-hidden=""
          data-look="plain"
          // No transitions: the global reduced-motion rule would have the old padding measured.
          className={`group absolute top-0 left-0 rounded-md border ${item.tone === 'you' ? '' : 'bg-bg/85'} px-2 py-0.75 font-mono leading-tight font-medium whitespace-nowrap transition-none data-hidden:invisible data-[look=focused]:border-accent-soft ${TONES[item.tone]}`}
        >
          {item.phase !== undefined && <span className="hidden group-data-[look=selected]:inline">pod/</span>}
          {item.text}
          {item.phase !== undefined && (
            <>
              <span className={`hidden group-data-[look=selected]:inline ${PHASES[item.phase]}`}>
                {` ${item.phase}`}
              </span>
              <span
                data-label-pointer
                className="absolute -bottom-1.5 left-1/2 hidden size-2.5 -translate-x-1/2 rotate-45 border-r border-b border-accent bg-surface-2 group-not-data-moved:group-data-[look=selected]:block"
              />
            </>
          )}
        </span>
      ))}
    </div>
  );
});
