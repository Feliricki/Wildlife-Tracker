import { describe, expect, it } from 'vitest';
import { CHART_BARS, summarizeLegs } from './animal-stats';

const H = 3_600_000;
const D = 24 * H;

describe('animal stats', () => {
  it('has nothing to say about no legs', () => {
    expect(summarizeLegs([], null)).toBeNull();
  });

  it('sums distance and works out a daily average and a top speed', () => {
    const stats = summarizeLegs([
      { startMs: 0, endMs: H, km: 10 },
      { startMs: H, endMs: 2 * H, km: 30 },
      { startMs: 2 * D, endMs: 2 * D + H, km: 20 },
    ], null)!;
    expect(stats.distanceKm).toBe(60);
    expect(stats.maxSpeedKmh).toBe(30);
    expect(stats.kmPerDay).toBeCloseTo(60 / (2 + 1 / 24), 5);
  });

  it('ignores legs that stick out of the window and tiny legs when finding the top speed', () => {
    const stats = summarizeLegs([
      { startMs: 0, endMs: H, km: 10 },
      { startMs: H, endMs: H + 1000, km: 5 },
      { startMs: 5 * H, endMs: 6 * H, km: 99 },
    ], [0, 2 * H])!;
    expect(stats.legs).toBe(2);
    expect(stats.maxSpeedKmh).toBe(10);
  });

  it('charts the distance over time with at most the allowed number of bars', () => {
    const legs = Array.from({ length: 200 }, (_, i) => ({ startMs: i * D, endMs: (i + 1) * D, km: 1 }));
    const stats = summarizeLegs(legs, null)!;
    expect(stats.bars).toHaveLength(CHART_BARS);
    expect(stats.bars.reduce((a, b) => a + b, 0)).toBe(200);
  });
});

describe('altitude profile', () => {
  const legs = [
    { startMs: 0, endMs: D, km: 1 },
    { startMs: D, endMs: 2 * D, km: 1 },
    { startMs: 2 * D, endMs: 3 * D, km: 1 },
  ];

  it('is missing when the study records no altitude', () => {
    expect(summarizeLegs(legs, null)!.altitude).toBeUndefined();
  });

  it('averages the readings in each slice and keeps the spread', () => {
    const { altitude } = summarizeLegs(legs, null, [
      { timeMs: 0, altitudeM: 100 }, { timeMs: H, altitudeM: 200 },
      { timeMs: 2 * D, altitudeM: 400 },
    ])!;
    expect(altitude!.minM).toBe(100);
    expect(altitude!.maxM).toBe(400);
    expect(altitude!.meanM).toBeCloseTo(700 / 3, 5);
    expect(altitude!.slices.length).toBe(3);
    expect(altitude!.slices[0]).toBe(150);
    expect(altitude!.slices[1]).toBeNull();
    expect(altitude!.lows[0]).toBe(100);
    expect(altitude!.highs[0]).toBe(200);
    expect(altitude!.slices[2]).toBe(400);
  });

  it('ignores readings outside the window and readings that are not numbers', () => {
    const { altitude } = summarizeLegs(legs, [0, D], [
      { timeMs: 0, altitudeM: 10 }, { timeMs: 2 * D, altitudeM: 999 }, { timeMs: 1, altitudeM: NaN },
    ])!;
    expect(altitude!.maxM).toBe(10);
  });
});
