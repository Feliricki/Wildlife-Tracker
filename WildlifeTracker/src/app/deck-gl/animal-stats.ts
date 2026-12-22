import type { TimeWindow } from './time-filter';

/** How many bars the little chart of an animal's movement has at most. */
export const CHART_BARS = 36;

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** One stretch between two events of one animal. */
export interface Leg {
  startMs: number;
  endMs: number;
  km: number;
}

/** What the animal's card says. */
export interface AnimalStats {
  /** The stretches between events that were counted. */
  legs: number;
  firstMs: number;
  lastMs: number;
  distanceKm: number;
  /** The distance divided by the days between the first and last event (at least one day). */
  kmPerDay: number;
  /** The fastest stretch that lasted long enough to be trusted, in km/h. */
  maxSpeedKmh: number;
  /** Distance covered in each equal slice of the time the animal was tracked, for a bar chart. */
  bars: number[];
  /** How long one bar stands for. */
  barMs: number;
}

/** Stretches shorter than this don't count towards the top speed: a few seconds of GPS jitter would read as a sprint. */
const MIN_LEG_FOR_SPEED = 5 * 60_000;

/**
 * Sums up an animal's legs inside a window. A leg counts when it lies wholly inside the window, the same rule the
 * layers use to draw it. Returns null when nothing is left.
 */
export function summarizeLegs(legs: Iterable<Leg>, window: TimeWindow | null): AnimalStats | null {
  const kept: Leg[] = [];
  for (const leg of legs) {
    if (!Number.isFinite(leg.startMs) || !Number.isFinite(leg.endMs)) continue;
    if (window !== null && (leg.startMs < window[0] || leg.endMs > window[1])) continue;
    kept.push(leg);
  }
  if (kept.length === 0) return null;

  let firstMs = Infinity, lastMs = -Infinity, distanceKm = 0, maxSpeedKmh = 0;
  for (const leg of kept) {
    firstMs = Math.min(firstMs, leg.startMs);
    lastMs = Math.max(lastMs, leg.endMs);
    distanceKm += leg.km;
    const ms = leg.endMs - leg.startMs;
    if (ms >= MIN_LEG_FOR_SPEED) maxSpeedKmh = Math.max(maxSpeedKmh, leg.km / (ms / HOUR));
  }

  const span = Math.max(lastMs - firstMs, 1);
  // One bar per day when the animal was tracked for a few weeks; for longer, an even split into the most bars allowed.
  const bars = Math.max(1, Math.min(CHART_BARS, Math.ceil(span / DAY)));
  const barMs = span / bars;
  const chart = new Array<number>(bars).fill(0);
  for (const leg of kept) chart[Math.min(bars - 1, Math.floor((leg.startMs - firstMs) / barMs))] += leg.km;

  return { legs: kept.length, firstMs, lastMs, distanceKm, kmPerDay: distanceKm / Math.max(1, span / DAY), maxSpeedKmh, bars: chart, barMs };
}
