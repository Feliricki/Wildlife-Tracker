/**
 * Level of detail for the event dots. Where events bunch up, hundreds of dots land on the same few pixels and the GPU
 * pays for every one of them. Each point is given the coarsest zoom at which it is the first one in its cell of
 * CELL_PIXELS; the layer then draws only the points whose level the current zoom has reached, so a hotspot is a single
 * dot per cell until the map is zoomed in far enough to tell them apart.
 *
 * The levels are worked out in the worker, once per point, and the layer only changes a filter range when the zoom moves.
 */

const TILE = 512;
const CELL_PIXELS = 3;
/** Level L stands for map zoom 2 * L. */
const ZOOM_PER_LEVEL = 2;
export const MAX_LOD_LEVEL = 8;
const MAX_LATITUDE = 85.0511;
/** A cell's column and row never reach 2^25, so the two fit in one number. */
const ROW_RANGE = 2 ** 25;

/** The highest level drawn at this zoom. At zoom 15 and beyond that is every point. */
export function lodCeiling(zoom: number): number {
  return Math.max(0, Math.min(MAX_LOD_LEVEL, Math.floor((zoom + 1) / ZOOM_PER_LEVEL)));
}

/** Position on the world map, from 0 to 1 in both directions. */
function mercator(longitude: number, latitude: number): [number, number] {
  const sine = Math.sin((Math.max(-MAX_LATITUDE, Math.min(MAX_LATITUDE, latitude)) * Math.PI) / 180);
  return [(longitude + 180) / 360, 0.5 - Math.log((1 + sine) / (1 - sine)) / (4 * Math.PI)];
}

/** The cell of CELL_PIXELS that a place falls in at the zoom of a level, as one number. */
function cellKey(x: number, y: number, level: number): number {
  const cells = (TILE * 2 ** (level * ZOOM_PER_LEVEL)) / CELL_PIXELS;
  return Math.floor(x * cells) * ROW_RANGE + Math.floor(y * cells);
}

/** Which vertices of a path are kept at each level below the finest, as one list per level laid end to end. */
export interface PathKeeps {
  indices: Uint32Array;
  /** Level L's vertices are `indices[offsets[L] .. offsets[L + 1])`. */
  offsets: Uint32Array;
}

/**
 * A path drawn small needn't have a vertex for every event: of a run of vertices in one cell, the first stands for all.
 * The first and last vertex always stay. `positions` holds the segments' start and end (x, y, x, y), so a path of
 * `count` segments has `count + 1` vertices. The finest level is the whole path and is not listed.
 */
export function pathKeeps(positions: Float32Array, count: number, stride = 4): PathKeeps {
  const vertices = count + 1;
  const xs = new Float64Array(vertices);
  const ys = new Float64Array(vertices);
  for (let i = 0; i < vertices; i++) {
    const [x, y] = i < count
      ? mercator(positions[i * stride], positions[i * stride + 1])
      : mercator(positions[count * stride - 2], positions[count * stride - 1]);
    xs[i] = x;
    ys[i] = y;
  }

  const lists: number[][] = [];
  for (let level = 0; level < MAX_LOD_LEVEL; level++) {
    const kept: number[] = [];
    let last = NaN;
    for (let i = 0; i < vertices; i++) {
      const key = cellKey(xs[i], ys[i], level);
      if (i === 0 || i === vertices - 1 || key !== last) kept.push(i);
      last = key;
    }
    lists.push(kept);
  }

  const offsets = new Uint32Array(MAX_LOD_LEVEL + 1);
  lists.forEach((list, level) => (offsets[level + 1] = offsets[level] + list.length));
  const indices = new Uint32Array(offsets[MAX_LOD_LEVEL]);
  lists.forEach((list, level) => indices.set(list, offsets[level]));
  return { indices, offsets };
}

/** Hands out levels, remembering which cells are taken by the points seen so far (across chunks and animals). */
export class PointLod {
  private taken: Set<number>[] = this.empty();

  reset(): void {
    this.taken = this.empty();
  }

  /**
   * The level of each point of a chunk. `positions` holds the segments' end points (x, y of the start, then of the end),
   * and the points are the start of every segment.
   */
  levels(positions: Float32Array, count: number, stride = 4): Uint8Array {
    const levels = new Uint8Array(count);
    for (let i = 0; i < count; i++) levels[i] = this.levelOf(positions[i * stride], positions[i * stride + 1]);
    return levels;
  }

  private levelOf(longitude: number, latitude: number): number {
    const [x, y] = mercator(longitude, latitude);

    const keys: number[] = [];
    let level = 0;
    for (; level <= MAX_LOD_LEVEL; level++) {
      const key = cellKey(x, y, level);
      keys.push(key);
      // A finer cell can only be taken if the coarser one holding it is, so the first free cell ends the search.
      if (!this.taken[level].has(key)) break;
    }
    const first = Math.min(level, MAX_LOD_LEVEL);
    // It is now the first in its cell at its own level, and at every finer one.
    for (let l = first; l <= MAX_LOD_LEVEL; l++) {
      if (l >= keys.length) keys.push(cellKey(x, y, l));
      this.taken[l].add(keys[l]);
    }
    return first;
  }

  private empty(): Set<number>[] {
    return Array.from({ length: MAX_LOD_LEVEL + 1 }, () => new Set<number>());
  }
}
