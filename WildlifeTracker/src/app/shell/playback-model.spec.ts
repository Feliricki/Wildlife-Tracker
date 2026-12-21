import { describe, expect, it } from 'vitest';
import { FULL_RUN_SECONDS, advance, clampTime, resumeFrom, trailLength } from './playback-model';

const range = [1_000, 61_000] as const;

describe('playback model', () => {
  it('runs through the whole range in a minute at normal speed', () => {
    expect(advance(1_000, FULL_RUN_SECONDS, 1, range)).toEqual({ time: 61_000, ended: true });
  });

  it('runs faster at higher speeds and slower at lower ones', () => {
    expect(advance(1_000, 1, 1, range).time).toBe(2_000);
    expect(advance(1_000, 1, 5, range).time).toBe(6_000);
    expect(advance(1_000, 1, 0.5, range).time).toBe(1_500);
  });

  it('never leaves the range', () => {
    expect(advance(60_900, 10, 10, range)).toEqual({ time: 61_000, ended: true });
    expect(advance(0, 0, 1, range).time).toBe(1_000);
  });

  it('resumes where it stopped, and starts over from the end or from nothing', () => {
    expect(resumeFrom(30_000, range)).toBe(30_000);
    expect(resumeFrom(61_000, range)).toBe(1_000);
    expect(resumeFrom(null, range)).toBe(1_000);
    expect(resumeFrom(500, range)).toBe(1_000);
  });

  it('keeps a time inside the range', () => {
    expect(clampTime(0, range)).toBe(1_000);
    expect(clampTime(99_999, range)).toBe(61_000);
    expect(clampTime(5_000, range)).toBe(5_000);
  });

  it('makes a trail a share of the extent', () => {
    const extent = { start: 0, end: 1_000_000 };
    expect(trailLength('short', extent)).toBeLessThan(trailLength('medium', extent));
    expect(trailLength('medium', extent)).toBeLessThan(trailLength('long', extent));
    expect(trailLength('long', extent)).toBe(200_000);
  });
});
