/**
 * Layers filter on a Float32 attribute, which can't hold milliseconds since 1970 (that needs more than 24 bits).
 * Times are therefore counted in days since 2000, which a Float32 holds to about a minute for the next few decades.
 */
const EPOCH_2000_MS = Date.UTC(2000, 0, 1);
const DAY_MS = 86_400_000;

export function toFilterDays(ms: number): number {
  return (ms - EPOCH_2000_MS) / DAY_MS;
}

/** A stretch of time as Unix milliseconds, both ends included. */
export type TimeWindow = readonly [start: number, end: number];

/**
 * The stretch the heat layers show while playing: the last `trailMs` before the clock, kept inside the window the user chose.
 * Null when the clock lies outside the window.
 */
export function slidingWindow(time: number, trailMs: number, window: TimeWindow | null): TimeWindow | null {
  const start = Math.max(time - trailMs, window?.[0] ?? -Infinity);
  const end = Math.min(time, window?.[1] ?? Infinity);
  return start <= end ? [start, end] : null;
}

/** The range the layers filter on. With no window it is wide open. */
export function filterRange(window: TimeWindow | null): [number, number] {
  return window === null ? [-1e6, 1e6] : [toFilterDays(window[0]), toFilterDays(window[1])];
}

/** What each segment is filtered on: the day it starts, and one more for the last vertex, where the last segment ends. */
export function filterTimes(sourceTimestamps: Float64Array, destinationTimestamps: Float64Array, segments: number): Float32Array {
  const days = new Float32Array(segments + 1);
  for (let i = 0; i < segments; i++) days[i] = toFilterDays(sourceTimestamps[i * 2]);
  if (segments > 0) days[segments] = toFilterDays(destinationTimestamps[(segments - 1) * 2]);
  return days;
}
