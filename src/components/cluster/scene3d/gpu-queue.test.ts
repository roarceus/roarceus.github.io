import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { fences } from '../../../../tests/support/fences';
import { afterQueue } from './gpu-queue';

describe('afterQueue (#411)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const waiting = (done: () => boolean) => {
    const gl = { ...fences(done), flush: vi.fn() };
    const over = vi.fn();
    void afterQueue(gl).then(over);
    return { gl, over };
  };

  it('is over once the graphics are done with all they were sent, and sends it first', async () => {
    let done = false;
    const { gl, over } = waiting(() => done);
    expect(gl.flush).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(2000);
    expect(over).not.toHaveBeenCalled();
    done = true;
    await vi.advanceTimersByTimeAsync(50);
    expect(over).toHaveBeenCalledOnce();
  });

  it('gives up on a driver that never answers', async () => {
    const { over } = waiting(() => false);
    await vi.advanceTimersByTimeAsync(5100);
    expect(over).toHaveBeenCalledOnce();
  });
});
