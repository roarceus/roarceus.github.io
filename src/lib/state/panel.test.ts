import { describe, expect, it } from 'vitest';

import { keepsCamera } from './panel';

describe('keepsCamera', () => {
  it('keeps the camera only for the skills list (top skills)', () => {
    expect(keepsCamera({ kind: 'skills' })).toBe(true);
    expect(keepsCamera({ kind: 'experience' })).toBe(false);
    expect(keepsCamera({ kind: 'node', name: 'mastercontrol' })).toBe(false);
    expect(keepsCamera(undefined)).toBe(false);
  });
});
