import { describe, expect, it } from 'vitest';
import { RATES, advance, autoRate, clampTime, ratesFor, resumeFrom, trailLength } from './playback-model';

const range = [1_000, 61_000] as const;
const DAY = 86_400_000;
const rate = (id: string) => RATES.find(rate => rate.id === id)!;

describe('playback model', () => {
  it('moves the clock by the rate for every second watched', () => {
    expect(advance(1_000, 1, 1_000, range).time).toBe(2_000);
    expect(advance(1_000, 2.5, 4_000, range).time).toBe(11_000);
  });

  it('never leaves the range', () => {
    expect(advance(60_900, 10, 10_000, range)).toEqual({ time: 61_000, ended: true });
    expect(advance(0, 0, 1_000, range).time).toBe(1_000);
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

  it('offers slow rates for any range, and fast ones only where they last', () => {
    const week = ratesFor(7 * DAY).map(rate => rate.id);
    expect(week).toContain('1h');
    expect(week).not.toContain('1mo');
    expect(ratesFor(10 * 365 * DAY).map(rate => rate.id)).toContain('3mo');
    expect(ratesFor(1).length).toBe(1);
  });

  it('lets a typical animal take about 40 seconds on Auto, however long the study runs', () => {
    const month = Array.from({ length: 5 }, () => ({ start: 0, end: 30 * DAY }));
    expect(autoRate(month, RATES).id).toBe('1d');
    // A decade-long study of animals tracked for a few months each still gets a pace that suits a single animal.
    const decade = [{ start: 0, end: 90 * DAY }, { start: 0, end: 100 * DAY }, { start: 0, end: 3650 * DAY }];
    expect(autoRate(decade, RATES).id).toBe('3d');
  });

  it('falls back to a middle rate without any spans', () => {
    expect(autoRate([], RATES)).toBe(RATES[4]);
  });

  it('makes a trail cover a few seconds of watching at whatever rate', () => {
    expect(trailLength('medium', rate('1d'))).toBe(16 * DAY);
    expect(trailLength('short', rate('1w'))).toBeLessThan(trailLength('long', rate('1w')));
  });
});
