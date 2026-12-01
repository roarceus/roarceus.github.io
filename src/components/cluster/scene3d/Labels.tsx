import { memo, useEffect, useImperativeHandle, useRef, type Ref } from 'react';

import { declutter, type LabelCandidate, type Rect, type Spot } from '@/lib/scene/declutter';

export interface LabelItem {
  /** The object key (`pod:asktrace`), or the layout label's id for labels with no object. */
  key: string;
  text: string;
  /** A muted second line (`SchedulingDisabled` on cordoned eras). */
  note?: string | undefined;
  /** The floating label (4c): shown before `text` while selected (`pod/`). */
  prefix?: string | undefined;
  /** The floating label (4c): a muted line shown while selected (a pod's phase and node). */
  detail?: string | undefined;
  /** Shown whenever there's room (node names); the rest only for the selection, focus, or hover. */
  always: boolean;
}

/** One drawn frame, as the label layer needs it. */
export interface LabelFrame {
  width: number;
  height: number;
  /** Where a label may go on screen, best first, in pixels from the scene box's top left. */
  project: (key: string) => readonly Spot[] | undefined;
  selected: string | undefined;
  /** The keyboard list's focus, or the pointer's hover. */
  focused: string | undefined;
  /** Overlays the labels stay off (Home, the crumbs, the legend), in the box's pixels. */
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

/**
 * The scene's label layer (stage-4 design doc §9): HTML over the canvas, rendered once per scene.
 * Each drawn frame calls `update`, which projects the anchors, runs the declutter pass, and writes
 * positions and visibility straight to the spans, so a frame never re-renders React. Decorative like
 * the canvas: the object list and the panel carry the same names. Every label sits on the scene's
 * background at 85%, so even the muted note keeps AA contrast over a lit platform.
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
          if (!item.always && !isSelected && !isFocused) continue;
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
            // the tag of the object the keyboard is on); then the node names.
            rank: isSelected ? 0 : isFocused ? 1 : 2,
            keep: isSelected || isFocused,
            spots,
            ...measured,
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
      className="pointer-events-none absolute inset-0 overflow-hidden"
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
          className="group absolute top-0 left-0 rounded border border-transparent bg-(--scene-bg)/85 px-1 font-mono text-xs leading-4 whitespace-nowrap text-text data-hidden:invisible data-[look=focused]:border-border-strong data-[look=focused]:bg-surface-1 data-[look=selected]:border-accent-soft data-[look=selected]:bg-surface-1 data-[look=selected]:text-accent-soft"
        >
          {item.prefix !== undefined && (
            <span data-label-prefix className="hidden group-data-[look=selected]:inline">
              {item.prefix}
            </span>
          )}
          {item.text}
          {item.note !== undefined && <span className="block text-text-muted">{item.note}</span>}
          {item.detail !== undefined && (
            <span data-label-detail className="hidden text-text-muted group-data-[look=selected]:block">
              {item.detail}
            </span>
          )}
        </span>
      ))}
    </div>
  );
});
