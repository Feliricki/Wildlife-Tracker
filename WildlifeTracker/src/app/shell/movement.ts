/**
 * When animals are actually moving, for jumping over the stretches where nothing happens. A leg is one stretch between two events;
 * it counts as movement when the animal got somewhere at more than a standing animal's GPS jitter would explain.
 */
export interface Leg {
  startMs: number;
  endMs: number;
  km: number;
}

/** Less than this far, or slower than this, is an animal standing still (with the noise of a GPS fix). */
export const MIN_MOVE_KM = 0.05;
export const MIN_MOVE_KMH = 0.2;

export type Interval = readonly [start: number, end: number];

/** The stretches of time in which at least one animal is moving, sorted and with overlapping ones joined. */
export function movementIntervals(legs: Iterable<Leg>): Interval[] {
  const moving: [number, number][] = [];
  for (const { startMs, endMs, km } of legs) {
    const hours = (endMs - startMs) / 3_600_000;
    if (!(hours > 0) || !(km >= MIN_MOVE_KM) || km / hours < MIN_MOVE_KMH) continue;
    moving.push([startMs, endMs]);
  }
  moving.sort((a, b) => a[0] - b[0]);

  const merged: [number, number][] = [];
  for (const [start, end] of moving) {
    const last = merged[merged.length - 1];
    if (last !== undefined && start <= last[1]) last[1] = Math.max(last[1], end);
    else merged.push([start, end]);
  }
  return merged;
}

/** Index of the last interval that starts at or before the time, or -1. */
function lastStartingBy(intervals: readonly Interval[], time: number): number {
  let low = 0, high = intervals.length - 1, found = -1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    if (intervals[middle][0] <= time) { found = middle; low = middle + 1; } else high = middle - 1;
  }
  return found;
}

/** True when no animal is moving at that moment. */
export function isQuiet(intervals: readonly Interval[], time: number): boolean {
  const at = lastStartingBy(intervals, time);
  return at < 0 || time > intervals[at][1];
}

/** Where the clock should be: the same moment if something moves, else the start of the next movement (or the same moment if none is left). */
export function skipQuiet(intervals: readonly Interval[], time: number): number {
  if (!isQuiet(intervals, time)) return time;
  const next = intervals[lastStartingBy(intervals, time) + 1];
  return next === undefined ? time : next[0];
}

/** The start of the next stretch of movement after the moment, or null when there is none. */
export function nextMovement(intervals: readonly Interval[], time: number): number | null {
  return intervals[lastStartingBy(intervals, time) + 1]?.[0] ?? null;
}

/** The start of the stretch the moment is in, or if it is at that start (or in a quiet spell), of the one before. Null when there is none. */
export function previousMovement(intervals: readonly Interval[], time: number): number | null {
  const at = lastStartingBy(intervals, time);
  if (at < 0) return null;
  if (time > intervals[at][0] + 1_000) return intervals[at][0];
  return intervals[at - 1]?.[0] ?? null;
}
