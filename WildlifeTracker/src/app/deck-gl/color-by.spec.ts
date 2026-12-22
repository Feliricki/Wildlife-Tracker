import { describe, expect, it } from 'vitest';
import { altitudeColor, hourColor, makeColorResolver, monthColor, segmentColorBuffer, sexColor, speedColor } from './color-by';

describe('speedColor', () => {
  it('uses the stop colors exactly and blends between them', () => {
    expect(speedColor(0)).toEqual([99, 102, 241]);
    expect(speedColor(1)).toEqual([6, 182, 212]);
    expect(speedColor(100)).toEqual([239, 68, 68]);
    expect(speedColor(3)).toEqual([20, 190, 153]);
  });

  it('is gray when the speed is unknown', () => {
    expect(speedColor(NaN)).toEqual([148, 163, 184]);
  });
});

describe('monthColor', () => {
  it('gives each month its own color', () => {
    const colors = new Set(Array.from({ length: 12 }, (_, month) => monthColor(month).join()));
    expect(colors.size).toBe(12);
  });
});

describe('makeColorResolver', () => {
  const details = new Map([['a', { localIdentifier: 'a', kind: 'individual' as const, sex: 'f', taxon: 'Grus grus' }]]);

  it('colors by sex and lets a picked color win', () => {
    expect(makeColorResolver('sex', details, new Map())('a')[0]).toEqual([...sexColor('f'), 255]);
    expect(makeColorResolver('sex', details, new Map([['a', [1, 2, 3, 255]]]))('a')[0]).toEqual([1, 2, 3, 255]);
  });

  it('gives every animal the one color, unless it has its own', () => {
    const resolve = makeColorResolver('uniform', details, new Map([['b', [1, 2, 3, 255]]]), [10, 20, 30, 255]);
    expect(resolve('a')[0]).toEqual([10, 20, 30, 255]);
    expect(resolve('b')[0]).toEqual([1, 2, 3, 255]);
  });

  it('ignores picked colors when every segment has its own', () => {
    const resolve = makeColorResolver('speed', details, new Map([['a', [1, 2, 3, 255]]]));
    expect(resolve('a')[0]).not.toEqual([1, 2, 3, 255]);
  });
});

describe('segmentColorBuffer', () => {
  it('colors each segment by its speed and repeats the last color for the end vertex', () => {
    const start = Date.UTC(2024, 0, 1);
    const hour = 3_600_000;
    // Two segments of one hour each: 5 km (5 km/h) and 60 km (60 km/h).
    const buffer = segmentColorBuffer('speed',
      new Float64Array([start, start, start + hour, start + hour]),
      new Float64Array([start + hour, start + hour, start + 2 * hour, start + 2 * hour]),
      new Float64Array([5, 5, 60, 60]), 2);
    expect([...buffer.slice(0, 4)]).toEqual([34, 197, 94, 255]);
    expect([...buffer.slice(4, 8)]).toEqual([239, 68, 68, 255]);
    expect([...buffer.slice(8, 12)]).toEqual([239, 68, 68, 255]);
  });
});

describe('altitude and device speed colors', () => {
  const times = new Float64Array([0, 0, 3_600_000, 3_600_000]);

  it('colors by altitude and leaves a segment without one gray', () => {
    const buffer = segmentColorBuffer('altitude', times, times, new Float64Array(4), 2, new Float64Array([0, 0, NaN, NaN]));
    expect([...buffer.slice(0, 3)]).toEqual([...altitudeColor(0)]);
    expect([...buffer.slice(4, 7)]).toEqual([148, 163, 184]);
  });

  it('reads the tag speed in metres per second as km/h', () => {
    const buffer = segmentColorBuffer('deviceSpeed', times, times, new Float64Array(4), 1, undefined, new Float64Array([5, 5]));
    expect([...buffer.slice(0, 3)]).toEqual([...speedColor(18)]);
  });

  it('is gray when the study does not record it', () => {
    expect([...segmentColorBuffer('altitude', times, times, new Float64Array(4), 1).slice(0, 3)]).toEqual([148, 163, 184]);
  });
});

describe('hourColor', () => {
  it('is brightest around noon and dark at night, and midnight meets 23:00', () => {
    const light = (c: readonly number[]) => c[0] + c[1] + c[2];
    expect(light(hourColor(12))).toBeGreaterThan(light(hourColor(0)));
    expect(light(hourColor(12))).toBeGreaterThan(light(hourColor(3)));
    const gap = (a: readonly number[], b: readonly number[]) => Math.abs(light(a) - light(b));
    expect(gap(hourColor(23), hourColor(0))).toBeLessThan(gap(hourColor(6), hourColor(0)));
  });

  it('colors a segment by the hour it started in', () => {
    const times = new Float64Array([Date.UTC(2024, 0, 1, 12), 0, Date.UTC(2024, 0, 1, 13), 0]);
    const buffer = segmentColorBuffer('hour', times, times, new Float64Array(4), 1);
    expect([...buffer.slice(0, 3)]).toEqual([...hourColor(12)]);
  });
});
