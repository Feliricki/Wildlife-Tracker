import { describe, expect, it } from 'vitest';
import { isQuiet, movementIntervals, nextMovement, previousMovement, skipQuiet } from './movement';

const H = 3_600_000;
const leg = (start: number, hours: number, km: number) => ({ startMs: start * H, endMs: (start + hours) * H, km });

describe('movementIntervals', () => {
  it('keeps legs where an animal got somewhere and drops those where it stood still', () => {
    const found = movementIntervals([leg(0, 1, 5), leg(1, 1, 0.01), leg(2, 24, 0.5)]);
    expect(found).toEqual([[0, H]]);
  });

  it('joins legs that touch or overlap, from any animal, whatever the order', () => {
    const found = movementIntervals([leg(10, 2, 3), leg(0, 2, 3), leg(2, 2, 3), leg(11, 3, 3)]);
    expect(found).toEqual([[0, 4 * H], [10 * H, 14 * H]]);
  });

  it('ignores legs without a duration or a distance', () => {
    expect(movementIntervals([leg(0, 0, 5), { startMs: 0, endMs: H, km: NaN }])).toEqual([]);
  });
});

describe('moving around quiet stretches', () => {
  const intervals = movementIntervals([leg(0, 2, 3), leg(10, 2, 3), leg(30, 5, 4)]);

  it('knows when nothing moves', () => {
    expect(isQuiet(intervals, 1 * H)).toBe(false);
    expect(isQuiet(intervals, 5 * H)).toBe(true);
    expect(isQuiet(intervals, 40 * H)).toBe(true);
  });

  it('jumps a quiet stretch to the next movement and leaves the moving alone', () => {
    expect(skipQuiet(intervals, 1 * H)).toBe(1 * H);
    expect(skipQuiet(intervals, 5 * H)).toBe(10 * H);
    expect(skipQuiet(intervals, 40 * H)).toBe(40 * H);
  });

  it('finds the next and the previous start of movement', () => {
    expect(nextMovement(intervals, 1 * H)).toBe(10 * H);
    expect(nextMovement(intervals, 5 * H)).toBe(10 * H);
    expect(nextMovement(intervals, 31 * H)).toBeNull();
    expect(previousMovement(intervals, 11 * H)).toBe(10 * H);
    expect(previousMovement(intervals, 10 * H)).toBe(0);
    expect(previousMovement(intervals, 5 * H)).toBe(0);
    expect(previousMovement(intervals, 0)).toBeNull();
  });
});
