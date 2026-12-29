import { describe, expect, it } from 'vitest';

import {
  STATUS_LOOK,
  STATUS_PILL,
  button,
  chip,
  focusRing,
  inputBorder,
  panel,
  plateButton,
  target,
} from './recipes';

const classes = (recipe: string): string[] => recipe.split(/\s+/).filter(Boolean);

describe('ui recipes', () => {
  it('fills primary buttons with --primary, with its dark text', () => {
    const primary = classes(button('primary'));
    expect(primary).toEqual(expect.arrayContaining(['bg-primary', 'text-on-accent']));
    expect(primary).not.toContain('bg-accent');
  });

  it('lightens the primary fill on hover, as the concept does', () => {
    const primary = classes(button('primary'));
    expect(primary.filter((c) => c.startsWith('hover:bg-'))).toEqual(['hover:bg-primary-hover']);
  });

  it('outlines inputs with the 3:1 input border', () => {
    expect(classes(inputBorder)).toEqual(['border', 'border-border-input']);
  });

  it('sets pills in mono 500, with the status color as pill text', () => {
    expect(classes(STATUS_PILL)).toEqual(expect.arrayContaining(['font-mono', 'font-medium', 'text-xs']));
    expect(STATUS_LOOK.running.color).toBe('text-status-running');
    expect(STATUS_LOOK.failed.color).toBe('text-status-failed');
  });

  it('outlines secondary buttons with the concept control border', () => {
    expect(classes(button('secondary'))).toContain('border-border-strong');
  });

  it('keeps ghost buttons unfilled', () => {
    expect(classes(button('ghost')).some((c) => c.startsWith('bg-'))).toBe(false);
  });

  it.each([
    ['primary button', button('primary')],
    ['secondary button', button('secondary')],
    ['ghost button', button('ghost')],
    ['chip', chip()],
  ])('gives every %s a 44px target and the focus ring', (_name, recipe) => {
    expect(classes(recipe)).toEqual(expect.arrayContaining([...classes(target), ...classes(focusRing)]));
    expect(classes(target)).toEqual(expect.arrayContaining(['min-h-11', 'min-w-11']));
  });

  it("draws the focus ring inside a plate's button, since the plate cuts off what sticks out (#315)", () => {
    for (const drawn of [plateButton(), plateButton('main'), plateButton('heal')].map(classes)) {
      const inside = classes(focusRing).map((c) =>
        c.replace('visible:outline-offset', 'visible:-outline-offset'),
      );
      expect(drawn).toEqual(expect.arrayContaining(inside));
      // Both set the same property, and this one would win.
      expect(drawn).not.toContain('focus-visible:outline-offset-2');
    }
  });

  it("draws a line under a plate's button on hover, and never fills it (#359)", () => {
    for (const drawn of [plateButton(), plateButton('main'), plateButton('heal')].map(classes)) {
      expect(drawn).toContain('hover:before:scale-x-100');
      expect(drawn.filter((c) => c.startsWith('hover:bg-'))).toEqual([]);
    }
    expect(classes(plateButton())).toContain('hover:text-accent');
    expect(classes(plateButton('main'))).toEqual(
      expect.arrayContaining(['bg-accent-fill', 'text-accent-soft', 'hover:text-accent']),
    );
    expect(classes(plateButton('heal'))).toContain('text-status-failed');
    expect(classes(plateButton('heal'))).not.toContain('hover:text-accent');
  });

  it('sets buttons in the concept type: Inter 13px', () => {
    expect(classes(button('primary'))).toEqual(expect.arrayContaining(['font-sans', 'text-[0.8125rem]']));
    expect(classes(button('primary'))).not.toContain('font-mono');
  });

  it('draws a concept-size button at 36px with an invisible hit area that makes it 44px tall', () => {
    const drawn = classes(button('secondary', 'concept'));
    expect(drawn).toEqual(expect.arrayContaining(['min-h-9', 'min-w-11', 'relative', 'after:-inset-y-1.25']));
    expect(drawn).not.toContain('min-h-11');
    expect(drawn).toEqual(expect.arrayContaining(classes(focusRing)));
  });

  it('sets chips in the system font with the control border', () => {
    expect(classes(chip())).toEqual(expect.arrayContaining(['font-mono', 'border-border-strong']));
  });

  it('draws panels on surface-1 with a hairline and large radius', () => {
    expect(classes(panel())).toEqual(
      expect.arrayContaining(['bg-surface-1', 'border', 'border-border', 'rounded-lg']),
    );
  });

  it('animates only colors, within the UI duration', () => {
    for (const recipe of [button('primary'), chip()]) {
      expect(classes(recipe)).toEqual(expect.arrayContaining(['transition-colors', 'duration-ui']));
    }
  });
});
