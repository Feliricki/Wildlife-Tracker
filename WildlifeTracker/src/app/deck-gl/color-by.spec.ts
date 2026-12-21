import { describe, expect, it } from 'vitest';
import { makeColorResolver, monthColor, segmentColorBuffer, sexColor, speedColor } from './color-by';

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
