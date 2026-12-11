import { useRef, useState, type FocusEvent, type KeyboardEvent } from 'react';

import { chip } from '@/components/ui/recipes';
import type { PodPhase } from '@/lib/content/cluster';
import type { SceneObject } from '@/lib/scene/objects';

interface Props {
  objects: readonly SceneObject[];
  /** The game's phase by pod slug (#238): a pod's details start with its phase, which this replaces. */
  phases?: Readonly<Record<string, PodPhase>>;
  /** The object whose button has focus, or undefined once focus leaves the list. */
  onFocus: (key: string | undefined) => void;
  onRun: (command: string) => void;
}

/**
 * The scene's keyboard twin (design doc stage-4 §12): one button per object, in the map's order, since
 * the canvas is hidden from assistive tech. Visually hidden until it takes focus, then a strip across
 * the top of the scene. One Tab stop (a toolbar with a roving tabindex), so tabbing past the scene costs
 * one press; the arrow keys, Home, and End move inside it. Enter runs the object's command.
 */
export function ObjectList({ objects, phases = {}, onFocus, onRun }: Props) {
  const detail = ({ key, detail }: SceneObject) => {
    const phase = key.startsWith('pod:') ? phases[key.slice('pod:'.length)] : undefined;
    return phase === undefined ? detail : detail?.replace(/^\w+/, phase);
  };
  const [current, setCurrent] = useState(0);
  const buttonsRef = useRef<(HTMLButtonElement | null)[]>([]);

  const move = (event: KeyboardEvent, index: number) => {
    const last = objects.length - 1;
    const next = {
      ArrowRight: Math.min(index + 1, last),
      ArrowLeft: Math.max(index - 1, 0),
      Home: 0,
      End: last,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    buttonsRef.current[next]?.focus();
  };

  const leave = (event: FocusEvent) => {
    if (!event.currentTarget.contains(event.relatedTarget)) onFocus(undefined);
  };

  return (
    <div
      role="toolbar"
      aria-label="Scene objects"
      onBlur={leave}
      className="pointer-events-auto sr-only focus-within:not-sr-only focus-within:flex focus-within:gap-1 focus-within:overflow-x-auto focus-within:rounded-md focus-within:border focus-within:border-border focus-within:bg-surface-1 focus-within:p-1"
    >
      {objects.map((object, index) => (
        <button
          key={object.key}
          ref={(element) => {
            buttonsRef.current[index] = element;
          }}
          type="button"
          tabIndex={index === current ? 0 : -1}
          data-object={object.key}
          // Starts with the visible text, so speech input can say what it sees (WCAG 2.5.3).
          aria-label={object.detail === undefined ? undefined : `${object.name}, ${String(detail(object))}`}
          className={`${chip()} shrink-0`}
          onFocus={(event) => {
            setCurrent(index);
            event.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' });
            onFocus(object.key);
          }}
          onKeyDown={(event) => {
            move(event, index);
          }}
          onClick={() => {
            onRun(object.command);
          }}
        >
          {object.name}
        </button>
      ))}
    </div>
  );
}
