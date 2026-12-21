/** The numbers behind playback: how fast time runs, how long a trail is, and where the clock stops. Kept apart from the component so they can be tested. */

/** Playing at 1x takes this long to run through the whole range. */
export const FULL_RUN_SECONDS = 60;

export const SPEEDS = [0.5, 1, 2, 5, 10] as const;
export type Speed = (typeof SPEEDS)[number];

/** A trail is a share of the whole extent, so it looks alike whether the study spans a week or a decade. */
export const TRAILS = [
  { id: 'short', label: 'Short trail', share: 0.02 },
  { id: 'medium', label: 'Medium trail', share: 0.06 },
  { id: 'long', label: 'Long trail', share: 0.2 },
] as const;
export type TrailId = (typeof TRAILS)[number]['id'];

export function trailLength(id: TrailId, extent: { start: number; end: number }): number {
  const share = TRAILS.find(trail => trail.id === id)?.share ?? 0.06;
  return Math.max(1, (extent.end - extent.start) * share);
}

/** The clock after `seconds` of playing: it never leaves the range, and `ended` says whether it reached the end. */
export function advance(time: number, seconds: number, speed: number, range: readonly [number, number]): { time: number; ended: boolean } {
  const [start, end] = range;
  const step = ((end - start) / FULL_RUN_SECONDS) * speed * seconds;
  const next = Math.min(end, Math.max(start, time + step));
  return { time: next, ended: next >= end };
}

/** Where playing begins: where it stopped, or the start when there is nowhere to resume from (or it already ran to the end). */
export function resumeFrom(time: number | null, range: readonly [number, number]): number {
  return time === null || time < range[0] || time >= range[1] ? range[0] : time;
}

export function clampTime(time: number, range: readonly [number, number]): number {
  return Math.min(range[1], Math.max(range[0], time));
}
