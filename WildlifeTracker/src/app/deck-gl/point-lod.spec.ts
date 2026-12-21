import { describe, expect, it } from 'vitest';
import { MAX_LOD_LEVEL, PointLod, lodCeiling, pathKeeps } from './point-lod';

/** Segments' start points as the encoder lays them out: x, y of the start, then x, y of the end. */
const positions = (...points: [number, number][]) => new Float32Array(points.flatMap(([x, y]) => [x, y, x, y]));

describe('point level of detail', () => {
  it('draws everything from zoom 15 and a coarser set before', () => {
    expect(lodCeiling(15)).toBe(MAX_LOD_LEVEL);
    expect(lodCeiling(22)).toBe(MAX_LOD_LEVEL);
    expect(lodCeiling(0)).toBe(0);
    expect(lodCeiling(6)).toBeLessThan(MAX_LOD_LEVEL);
  });

  it('gives a point alone in its cell the coarsest level', () => {
    expect([...new PointLod().levels(positions([10, 10]), 1)]).toEqual([0]);
  });

  it('puts later points in an occupied cell at finer levels', () => {
    const [first, second, third] = new PointLod().levels(positions([10, 10], [10.0000001, 10], [10.0000002, 10]), 3);
    expect(first).toBe(0);
    expect(second).toBeGreaterThan(first);
    expect(third).toBeGreaterThanOrEqual(second);
  });

  it('keeps distant points at the coarsest level', () => {
    expect([...new PointLod().levels(positions([10, 10], [60, 40], [-100, -30]), 3)]).toEqual([0, 0, 0]);
  });

  it('remembers cells between chunks until it is reset', () => {
    const lod = new PointLod();
    lod.levels(positions([5, 5]), 1);
    expect(lod.levels(positions([5, 5]), 1)[0]).toBeGreaterThan(0);
    lod.reset();
    expect(lod.levels(positions([5, 5]), 1)[0]).toBe(0);
  });
});

describe('path level of detail', () => {
  /** A path through the given points, as segments laid out start x, y, end x, y. */
  const through = (...points: [number, number][]) =>
    new Float32Array(points.slice(0, -1).flatMap(([x, y], i) => [x, y, ...points[i + 1]]));
  const at = (keeps: ReturnType<typeof pathKeeps>, level: number) => [...keeps.indices.subarray(keeps.offsets[level], keeps.offsets[level + 1])];

  it('keeps one vertex of a run in the same cell, and always the first and last', () => {
    const near: [number, number][] = [[10, 10], [10.0000001, 10], [10.0000002, 10], [10.0000003, 10]];
    expect(at(pathKeeps(through(...near), 3), 0)).toEqual([0, 3]);
  });

  it('keeps every vertex that is far from the last one kept', () => {
    const far: [number, number][] = [[10, 10], [40, 10], [70, 10], [100, 10]];
    expect(at(pathKeeps(through(...far), 3), 0)).toEqual([0, 1, 2, 3]);
  });

  it('keeps more of the path at finer levels', () => {
    const walk: [number, number][] = Array.from({ length: 50 }, (_, i) => [10 + i * 0.001, 10]);
    const keeps = pathKeeps(through(...walk), 49);
    const sizes = Array.from({ length: MAX_LOD_LEVEL }, (_, level) => at(keeps, level).length);
    expect(sizes[0]).toBeLessThan(sizes[MAX_LOD_LEVEL - 1]);
    expect([...sizes].sort((a, b) => a - b)).toEqual(sizes);
  });
});
