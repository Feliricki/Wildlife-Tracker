/**
 * The numbers behind playback: how fast time runs, how long a trail is, and where the clock stops. Kept apart from the
 * component so they can be tested.
 *
 * Time runs at a rate of data time per second of watching ("1 day per second"), not as a share of the whole range: a
 * study that spans a decade would otherwise cross every animal's track in a blink.
 */

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export interface Rate {
  id: string;
  label: string;
  /** Milliseconds of data time that pass in one second of watching. */
  msPerSecond: number;
}

/** From a slow crawl to a fast forward. */
export const RATES: readonly Rate[] = [
  { id: '1h', label: '1 hour / s', msPerSecond: HOUR },
  { id: '3h', label: '3 hours / s', msPerSecond: 3 * HOUR },
  { id: '12h', label: '12 hours / s', msPerSecond: 12 * HOUR },
  { id: '1d', label: '1 day / s', msPerSecond: DAY },
  { id: '3d', label: '3 days / s', msPerSecond: 3 * DAY },
  { id: '1w', label: '1 week / s', msPerSecond: 7 * DAY },
  { id: '2w', label: '2 weeks / s', msPerSecond: 14 * DAY },
  { id: '1mo', label: '1 month / s', msPerSecond: 30 * DAY },
  { id: '3mo', label: '3 months / s', msPerSecond: 90 * DAY },
];

export const AUTO = 'auto';

/** A rate that would run through the range in less than this is no use. */
const MIN_RUN_SECONDS = 4;
/** What Auto aims for: a typical animal's track takes this long to run. */
const AUTO_TRACK_SECONDS = 40;

/** The rates worth offering for a range: the fast ones would be over almost at once. */
export function ratesFor(length: number): readonly Rate[] {
  const usable = RATES.filter(rate => length / rate.msPerSecond >= MIN_RUN_SECONDS);
  return usable.length > 0 ? usable : [RATES[0]];
}

/** The rate that takes about AUTO_TRACK_SECONDS to run through the typical (median) animal's span. */
export function autoRate(spans: Iterable<{ start: number; end: number }>, options: readonly Rate[]): Rate {
  const lengths = [...spans].map(span => span.end - span.start).filter(length => length > 0).sort((a, b) => a - b);
  if (lengths.length === 0) return options[Math.floor(options.length / 2)];

  const wanted = lengths[Math.floor(lengths.length / 2)] / AUTO_TRACK_SECONDS;
  // The nearest rate on a log scale: 2 days a second is as far from 1 as from 4.
  return options.reduce((best, rate) =>
    Math.abs(Math.log(rate.msPerSecond / wanted)) < Math.abs(Math.log(best.msPerSecond / wanted)) ? rate : best);
}

/** A trail covers a few seconds of watching, so it looks alike at every rate. */
export const TRAILS = [
  { id: 'short', label: 'Short trail', seconds: 6 },
  { id: 'medium', label: 'Medium trail', seconds: 16 },
  { id: 'long', label: 'Long trail', seconds: 40 },
] as const;
export type TrailId = (typeof TRAILS)[number]['id'];

export function trailLength(id: TrailId, rate: Rate): number {
  const seconds = TRAILS.find(trail => trail.id === id)?.seconds ?? 8;
  return rate.msPerSecond * seconds;
}

/** The clock after `seconds` of playing: it never leaves the range, and `ended` says whether it reached the end. */
export function advance(time: number, seconds: number, msPerSecond: number, range: readonly [number, number]): { time: number; ended: boolean } {
  const [start, end] = range;
  const next = Math.min(end, Math.max(start, time + msPerSecond * seconds));
  return { time: next, ended: next >= end };
}

/** Where playing begins: where it stopped, or the start when there is nowhere to resume from (or it already ran to the end). */
export function resumeFrom(time: number | null, range: readonly [number, number]): number {
  return time === null || time < range[0] || time >= range[1] ? range[0] : time;
}

export function clampTime(time: number, range: readonly [number, number]): number {
  return Math.min(range[1], Math.max(range[0], time));
}
