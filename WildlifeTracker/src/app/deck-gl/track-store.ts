import { ColorBy, segmentColorBuffer } from './color-by';
import { Interval, movementIntervals } from '../shell/movement';

type SegmentMode = Extract<ColorBy, 'speed' | 'deviceSpeed' | 'altitude' | 'month' | 'hour'>;
import { toEventPoints, toSegmentDetails, toTrackLines } from './track-decoder';
import type { TimeSpan } from '../events/event-summary';
import { summarizeLegs, type AltitudeSample, type AnimalStats, type Leg } from './animal-stats';
import type { TimeWindow } from './time-filter';
import type { ExportEvent } from '../studies/track-export';
import { toTripUnits } from './trip-units';
import type { EventPoint, Head, SegmentDetails, TrackChunkMessage, TrackLines } from './track-types';

const NONE: ReadonlySet<string> = new Set();

/** What the tooltip of one segment shows. */
export interface SegmentInfo {
  individual: string;
  from: [longitude: number, latitude: number];
  to: [longitude: number, latitude: number];
  startMs: number;
  endMs: number;
  distanceKm: number;
  distanceTravelledKm: number;
  /** Metres, when the study records it. */
  altitudeM?: number;
  /** The tag's ground speed in metres per second, when the study records it. */
  groundSpeedMs?: number;
}

/** What the tooltip of a whole path shows: one chunk of one animal's track from its first event to its last. */
export interface TrailInfo {
  individual: string;
  from: [longitude: number, latitude: number];
  to: [longitude: number, latitude: number];
  startMs: number;
  endMs: number;
  /** How far the animal moved within this chunk. */
  distanceKm: number;
}

const finiteOrUndefined = (value: number | undefined): number | undefined => (value !== undefined && Number.isFinite(value) ? value : undefined);

/** Everything received from the stream so far, in the shapes the layers need. */
export class TrackStore {
  /** One entry per streamed chunk; each becomes its own arc/line/scatterplot layer. */
  chunks: TrackLines[] = [];
  /** The numbers behind each segment's tooltip, parallel to `chunks`. */
  private details: SegmentDetails[] = [];
  /** All event locations, for the aggregation layers. */
  points: EventPoint[] = [];
  /** Rows added by the last chunk, so aggregation layers can update only those. */
  lastAddedRows?: { startRow: number; endRow: number };

  individuals = new Set<string>();
  eventCount = 0;
  /** The first and last event of each animal, and of all together. */
  spans = new Map<string, TimeSpan>();
  extent: TimeSpan | null = null;
  /** Colors of each segment for the modes that need them, per chunk. Built when first asked for. */
  private readonly segmentColorCache = new Map<SegmentMode, (Uint8Array | undefined)[]>();
  /** Whether any segment has an altitude, or a speed from the tag itself. */
  hasAltitude = false;
  hasDeviceSpeed = false;

  add(message: TrackChunkMessage): void {
    this.chunks = [...this.chunks, toTrackLines(message)];
    const details = toSegmentDetails(message);
    this.details.push(details);
    this.hasAltitude ||= details.altitudeM !== undefined;
    this.hasDeviceSpeed ||= details.groundSpeedMs !== undefined;

    const startRow = this.points.length;
    // A new array each time: deck.gl only notices changed data when the reference changes.
    this.points = this.points.concat(toEventPoints(message));
    this.lastAddedRows = this.chunks.length > 1 ? { startRow, endRow: this.points.length } : undefined;

    this.individuals.add(message.individualLocalIdentifier);
    this.widenSpans(message.individualLocalIdentifier, details);
    this.eventCount += message.length;
  }

  private widenSpans(individual: string, details: SegmentDetails): void {
    const last = details.sourceTimestamps.length / 2 - 1;
    const start = details.sourceTimestamps[0];
    const end = details.destinationTimestamps[last * 2];
    if (!Number.isFinite(start) || !Number.isFinite(end)) return;

    const own = this.spans.get(individual);
    this.spans.set(individual, { start: Math.min(own?.start ?? start, start), end: Math.max(own?.end ?? end, end) });
    this.extent = { start: Math.min(this.extent?.start ?? start, start), end: Math.max(this.extent?.end ?? end, end) };
  }

  /** Timestamps of each path vertex in trip units from an origin, built when first asked for. Reset when the origin changes. */
  private trips: { origin: number; times: (Float32Array | undefined)[] } = { origin: NaN, times: [] };

  /**
   * When each vertex of a chunk's path is reached, in hours since `origin`. A Float32 can't hold milliseconds since 1970,
   * so the layer counts from the start of the data instead.
   */
  tripTimes(chunkIndex: number, origin: number): Float32Array | undefined {
    const chunk = this.chunks[chunkIndex];
    const details = this.details[chunkIndex];
    if (!chunk || !details || chunk.length === 0) return undefined;
    if (this.trips.origin !== origin) this.trips = { origin, times: [] };

    let times = this.trips.times[chunkIndex];
    if (times === undefined) {
      const n = chunk.length;
      times = new Float32Array(n + 1);
      for (let i = 0; i < n; i++) times[i] = toTripUnits(details.sourceTimestamps[i * 2], origin);
      times[n] = toTripUnits(details.destinationTimestamps[(n - 1) * 2], origin);
      this.trips.times[chunkIndex] = times;
    }
    return times;
  }

  /**
   * Where every animal is at a moment. Animals on the move are `active` and sit between the two events around the time.
   * Those not tracked yet wait at their first event (`before`), and those whose track is over rest at their last (`after`).
   */
  headsAt(time: number, hidden: ReadonlySet<string> = NONE): Head[] {
    const heads: Head[] = [];
    this.chunks.forEach((chunk, index) => {
      const { individualLocalIdentifier: individual, length: n } = chunk;
      const details = this.details[index];
      if (n === 0 || !details || hidden.has(individual)) return;

      const { value } = chunk.positions;
      const start = details.sourceTimestamps[0];
      const end = details.destinationTimestamps[(n - 1) * 2];
      const span = this.spans.get(individual);

      if (time < start) {
        if (span?.start === start) heads.push({ individual, position: [value[0], value[1]], state: 'before' });
      } else if (time > end) {
        if (span?.end === end) heads.push({ individual, position: [value[n * 4 - 2], value[n * 4 - 1]], state: 'after' });
      } else {
        // The last segment that has started by `time`.
        let low = 0, high = n - 1;
        while (low < high) {
          const middle = (low + high + 1) >> 1;
          if (details.sourceTimestamps[middle * 2] <= time) low = middle; else high = middle - 1;
        }
        const from = details.sourceTimestamps[low * 2];
        const to = details.destinationTimestamps[low * 2];
        const share = to > from ? Math.min(1, Math.max(0, (time - from) / (to - from))) : 0;
        const at = low * 4;
        heads.push({
          individual,
          position: [value[at] + (value[at + 2] - value[at]) * share, value[at + 1] + (value[at + 3] - value[at + 1]) * share],
          state: 'active',
        });
      }
    });
    return heads;
  }

  /** One RGBA color per segment of a chunk (and one more for the last vertex), cached for as long as the chunk is. */
  segmentColors(chunkIndex: number, mode: SegmentMode): Uint8Array | undefined {
    const chunk = this.chunks[chunkIndex];
    const details = this.details[chunkIndex];
    if (!chunk || !details) return undefined;

    let perChunk = this.segmentColorCache.get(mode);
    if (!perChunk) this.segmentColorCache.set(mode, (perChunk = []));
    return (perChunk[chunkIndex] ??= segmentColorBuffer(
      mode, details.sourceTimestamps, details.destinationTimestamps, details.distanceKm, chunk.length, details.altitudeM, details.groundSpeedMs));
  }

  /** What to show for a segment, or undefined if there is no such segment. */
  segment(chunkIndex: number, segmentIndex: number): SegmentInfo | undefined {
    const chunk = this.chunks[chunkIndex];
    const details = this.details[chunkIndex];
    if (!chunk || !details || segmentIndex < 0 || segmentIndex >= chunk.length) return undefined;

    // Each segment has two vertices of two coordinates, and one value per vertex in the other arrays.
    const positions = chunk.positions.value;
    const vertex = segmentIndex * 2;
    const at = segmentIndex * 4;
    return {
      individual: chunk.individualLocalIdentifier,
      from: [positions[at], positions[at + 1]],
      to: [positions[at + 2], positions[at + 3]],
      startMs: details.sourceTimestamps[vertex],
      endMs: details.destinationTimestamps[vertex],
      distanceKm: details.distanceKm[vertex],
      distanceTravelledKm: details.distanceTravelledKm[vertex],
      altitudeM: finiteOrUndefined(details.altitudeM?.[vertex]),
      groundSpeedMs: finiteOrUndefined(details.groundSpeedMs?.[vertex]),
    };
  }

  /** What to show for a whole path (one chunk), or undefined if there is no such chunk. */
  trail(chunkIndex: number): TrailInfo | undefined {
    const chunk = this.chunks[chunkIndex];
    if (!chunk || chunk.length === 0) return undefined;
    const first = this.segment(chunkIndex, 0);
    const last = this.segment(chunkIndex, chunk.length - 1);
    if (!first || !last) return undefined;
    return {
      individual: first.individual,
      from: first.from,
      to: last.to,
      startMs: first.startMs,
      endMs: last.endMs,
      distanceKm: last.distanceTravelledKm - first.distanceTravelledKm + first.distanceKm,
    };
  }

  /** Distance, speed and movement over time for one animal, from its legs inside the window. */
  stats(individual: string, window: TimeWindow | null): AnimalStats | null {
    const legs: Leg[] = [];
    const altitudes: AltitudeSample[] = [];
    this.chunks.forEach((chunk, index) => {
      const details = this.details[index];
      if (chunk.individualLocalIdentifier !== individual || !details) return;
      for (let i = 0; i < chunk.length; i++) {
        const startMs = details.sourceTimestamps[i * 2];
        legs.push({ startMs, endMs: details.destinationTimestamps[i * 2], km: details.distanceKm[i * 2] });
        const altitudeM = finiteOrUndefined(details.altitudeM?.[i * 2]);
        if (altitudeM !== undefined) altitudes.push({ timeMs: startMs, altitudeM });
      }
    });
    return summarizeLegs(legs, window, altitudes);
  }

  /** Where each animal that is not hidden moves, as stretches of time (see shell/movement.ts). */
  movementIntervals(hidden: ReadonlySet<string> = NONE): Interval[] {
    const legs: Leg[] = [];
    this.chunks.forEach((chunk, index) => {
      const details = this.details[index];
      if (!details || hidden.has(chunk.individualLocalIdentifier)) return;
      for (let i = 0; i < chunk.length; i++) {
        legs.push({ startMs: details.sourceTimestamps[i * 2], endMs: details.destinationTimestamps[i * 2], km: details.distanceKm[i * 2] });
      }
    });
    return movementIntervals(legs);
  }

  /**
   * Every event of the animals that are shown and inside the window, in time order within each animal. A chunk lists the
   * start of each of its legs, so the end of its last leg is added unless the next chunk of the animal begins there.
   */
  exportEvents(hidden: ReadonlySet<string> = NONE, window: TimeWindow | null = null): ExportEvent[] {
    const starts = new Map<string, Set<number>>();
    this.chunks.forEach((chunk, index) => {
      const details = this.details[index];
      if (!details || chunk.length === 0) return;
      const own = starts.get(chunk.individualLocalIdentifier) ?? new Set<number>();
      own.add(details.sourceTimestamps[0]);
      starts.set(chunk.individualLocalIdentifier, own);
    });

    const events: ExportEvent[] = [];
    const inside = (time: number) => window === null || (time >= window[0] && time <= window[1]);
    this.chunks.forEach((chunk, index) => {
      const details = this.details[index];
      const individual = chunk.individualLocalIdentifier;
      if (!details || hidden.has(individual)) return;
      const positions = chunk.positions.value;
      for (let i = 0; i < chunk.length; i++) {
        const timeMs = details.sourceTimestamps[i * 2];
        if (!inside(timeMs)) continue;
        events.push({
          individual, timeMs, lon: positions[i * 4], lat: positions[i * 4 + 1],
          altitudeM: finiteOrUndefined(details.altitudeM?.[i * 2]), groundSpeedMs: finiteOrUndefined(details.groundSpeedMs?.[i * 2]),
        });
      }
      const last = chunk.length - 1;
      const endMs = details.destinationTimestamps[last * 2];
      if (last >= 0 && inside(endMs) && !starts.get(individual)?.has(endMs)) {
        events.push({ individual, timeMs: endMs, lon: positions[last * 4 + 2], lat: positions[last * 4 + 3] });
      }
    });
    return events.sort((a, b) => (a.individual < b.individual ? -1 : a.individual > b.individual ? 1 : a.timeMs - b.timeMs));
  }

  /** The box around every event of the animals that are not hidden (and inside the time window), as [[west, south], [east, north]], or null when there is nothing to frame. */
  bounds(hidden: ReadonlySet<string> = NONE, window: TimeWindow | null = null): [[number, number], [number, number]] | null {
    let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity;
    for (const { individual, location: [lon, lat], timestamp } of this.points) {
      if (hidden.has(individual)) continue;
      if (window !== null && (timestamp < window[0] || timestamp > window[1])) continue;
      if (lon < west) west = lon;
      if (lon > east) east = lon;
      if (lat < south) south = lat;
      if (lat > north) north = lat;
    }
    if (west === Infinity) return null;
    return [[west, south], [east, north]];
  }

  get isEmpty(): boolean {
    return this.chunks.length === 0;
  }

  clear(): void {
    this.chunks = [];
    this.details = [];
    this.points = [];
    this.lastAddedRows = undefined;
    this.individuals = new Set();
    this.eventCount = 0;
    this.hasAltitude = false;
    this.hasDeviceSpeed = false;
    this.spans = new Map();
    this.extent = null;
    this.segmentColorCache.clear();
    this.trips = { origin: NaN, times: [] };
  }
}
