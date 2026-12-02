import { describe, expect, it } from 'vitest';

import { STATUS_LOOK, STATUS_PILL, button, chip, focusRing, inputBorder, panel, target } from './recipes';

const classes = (recipe: string): string[] => recipe.split(/\s+/).filter(Boolean);

describe('ui recipes', () => {
  it('fills primary buttons with --primary, not --accent (white on --accent fails AA)', () => {
    const primary = classes(button('primary'));
    expect(primary).toEqual(expect.arrayContaining(['bg-primary', 'text-on-accent']));
    expect(primary).not.toContain('bg-accent');
  });

  it('darkens the primary fill on hover, as the concept does', () => {
    const primary = classes(button('primary'));
    expect(primary.filter((c) => c.startsWith('hover:bg-'))).toEqual(['hover:bg-primary-hover']);
  });

  it('outlines inputs with the 3:1 input border', () => {
    expect(classes(inputBorder)).toEqual(['border', 'border-border-input']);
  });

  it('sets pills in mono 500, with the concept pill text on running and failed', () => {
    expect(classes(STATUS_PILL)).toEqual(expect.arrayContaining(['font-mono', 'font-medium', 'text-xs']));
    expect(STATUS_LOOK.running.color).toBe('text-status-running-pill');
    expect(STATUS_LOOK.failed.color).toBe('text-status-failed-pill');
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
