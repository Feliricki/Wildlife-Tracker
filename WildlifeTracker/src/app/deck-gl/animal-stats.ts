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

/** One reading of height above the ellipsoid or sea level, in metres, at a moment. */
export interface AltitudeSample {
  timeMs: number;
  altitudeM: number;
}

/** How high the animal was over time, for the second chart of its card. */
export interface AltitudeProfile {
  minM: number;
  maxM: number;
  meanM: number;
  /** The average height in each equal slice of time, or null for a slice with no reading. */
  slices: (number | null)[];
  /** The lowest and highest reading in each slice, so the chart can show the spread. */
  lows: (number | null)[];
  highs: (number | null)[];
  /** How long one slice stands for. */
  sliceMs: number;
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
  /** Heights over time, when the study records altitude and the window holds readings. */
  altitude?: AltitudeProfile;
}

/** Stretches shorter than this don't count towards the top speed: a few seconds of GPS jitter would read as a sprint. */
const MIN_LEG_FOR_SPEED = 5 * 60_000;

/**
 * Sums up an animal's legs inside a window. A leg counts when it lies wholly inside the window, the same rule the
 * layers use to draw it. Returns null when nothing is left.
 */
export function summarizeLegs(legs: Iterable<Leg>, window: TimeWindow | null, altitudes: Iterable<AltitudeSample> = []): AnimalStats | null {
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

  return {
    legs: kept.length, firstMs, lastMs, distanceKm, kmPerDay: distanceKm / Math.max(1, span / DAY), maxSpeedKmh, bars: chart, barMs,
    altitude: summarizeAltitude(altitudes, window, firstMs, lastMs),
  };
}

/**
 * Heights over the time the animal was tracked, in as many slices as the distance chart has so that the two line up.
 * A reading counts when it lies inside the window. Returns undefined when there are none.
 */
export function summarizeAltitude(samples: Iterable<AltitudeSample>, window: TimeWindow | null, firstMs: number, lastMs: number): AltitudeProfile | undefined {
  const kept: AltitudeSample[] = [];
  for (const sample of samples) {
    if (!Number.isFinite(sample.timeMs) || !Number.isFinite(sample.altitudeM)) continue;
    if (window !== null && (sample.timeMs < window[0] || sample.timeMs > window[1])) continue;
    kept.push(sample);
  }
  if (kept.length === 0) return undefined;

  const span = Math.max(lastMs - firstMs, 1);
  const count = Math.max(1, Math.min(CHART_BARS, Math.ceil(span / DAY)));
  const sliceMs = span / count;
  const sums = new Array<number>(count).fill(0);
  const counts = new Array<number>(count).fill(0);
  const lows = new Array<number | null>(count).fill(null);
  const highs = new Array<number | null>(count).fill(null);

  let minM = Infinity, maxM = -Infinity, total = 0;
  for (const { timeMs, altitudeM } of kept) {
    const at = Math.max(0, Math.min(count - 1, Math.floor((timeMs - firstMs) / sliceMs)));
    sums[at] += altitudeM;
    counts[at]++;
    lows[at] = lows[at] === null ? altitudeM : Math.min(lows[at]!, altitudeM);
    highs[at] = highs[at] === null ? altitudeM : Math.max(highs[at]!, altitudeM);
    minM = Math.min(minM, altitudeM);
    maxM = Math.max(maxM, altitudeM);
    total += altitudeM;
  }
  return { minM, maxM, meanM: total / kept.length, slices: sums.map((sum, i) => (counts[i] === 0 ? null : sum / counts[i])), lows, highs, sliceMs };
}
