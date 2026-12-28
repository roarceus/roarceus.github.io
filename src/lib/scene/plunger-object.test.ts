import { expect, it } from 'vitest';

import { commandChips } from '@/config/chips';

import { PLUNGER_ROW } from './plunger-object';

it('breaks something, as the button does, and is named for that and for its bubble (#367)', () => {
  const chip = commandChips().find(({ group }) => group === 'break');
  expect(PLUNGER_ROW).toMatchObject({ name: chip?.label, command: chip?.command });
  expect(PLUNGER_ROW.label).toBe("Break something, the plunger that says Don't press");
});
