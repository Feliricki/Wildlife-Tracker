import { describe, expect, it } from 'vitest';
import { slidingWindow } from './time-filter';

describe('slidingWindow', () => {
  it('is the stretch just before the clock', () => {
    expect(slidingWindow(100, 30, null)).toEqual([70, 100]);
  });

  it('stays inside the window the user chose', () => {
    expect(slidingWindow(100, 30, [90, 200])).toEqual([90, 100]);
    expect(slidingWindow(300, 30, [90, 200])).toBeNull();
    expect(slidingWindow(50, 30, [90, 200])).toBeNull();
  });
});
