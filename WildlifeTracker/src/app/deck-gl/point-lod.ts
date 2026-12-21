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
    const x = (longitude + 180) / 360;
    const sine = Math.sin((Math.max(-MAX_LATITUDE, Math.min(MAX_LATITUDE, latitude)) * Math.PI) / 180);
    const y = 0.5 - Math.log((1 + sine) / (1 - sine)) / (4 * Math.PI);

    const keys: number[] = [];
    let level = 0;
    for (; level <= MAX_LOD_LEVEL; level++) {
      const cells = (TILE * 2 ** (level * ZOOM_PER_LEVEL)) / CELL_PIXELS;
      const key = Math.floor(x * cells) * ROW_RANGE + Math.floor(y * cells);
      keys.push(key);
      // A finer cell can only be taken if the coarser one holding it is, so the first free cell ends the search.
      if (!this.taken[level].has(key)) break;
    }
    const first = Math.min(level, MAX_LOD_LEVEL);
    // It is now the first in its cell at its own level, and at every finer one.
    for (let l = first; l <= MAX_LOD_LEVEL; l++) {
      if (l >= keys.length) {
        const cells = (TILE * 2 ** (l * ZOOM_PER_LEVEL)) / CELL_PIXELS;
        keys.push(Math.floor(x * cells) * ROW_RANGE + Math.floor(y * cells));
      }
      this.taken[l].add(keys[l]);
    }
    return first;
  }

  private empty(): Set<number>[] {
    return Array.from({ length: MAX_LOD_LEVEL + 1 }, () => new Set<number>());
  }
}
