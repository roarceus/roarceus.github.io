import { describe, expect, it } from 'vitest';

import { commandChips } from '@/config/chips';

import { plungerObject } from './plunger-object';

describe('plungerObject (#367)', () => {
  it('breaks something, and heals it while a pod fails, as the two buttons do', () => {
    const button = (group: string) => {
      const chip = commandChips().find((each) => each.group === group);
      return { name: chip?.label, command: chip?.command };
    };
    expect(plungerObject(false)).toMatchObject(button('break'));
    expect(plungerObject(true)).toMatchObject(button('heal'));
  });

  it("is named for what it does, and says what's on its bubble", () => {
    expect(plungerObject(false).label).toBe("Break something, the plunger that says Don't press");
    expect(plungerObject(true).label).toBe('Self-heal, the plunger that says Told you!');
  });
});
