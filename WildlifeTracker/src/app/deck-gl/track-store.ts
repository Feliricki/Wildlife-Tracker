import { ColorBy, segmentColorBuffer } from './color-by';
import { toEventPoints, toSegmentDetails, toTrackLines } from './track-decoder';
import type { TimeSpan } from '../events/event-summary';
import type { TimeWindow } from './time-filter';
import type { EventPoint, SegmentDetails, TrackChunkMessage, TrackLines } from './track-types';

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
  private readonly segmentColorCache = new Map<'speed' | 'month', (Uint8Array | undefined)[]>();

  add(message: TrackChunkMessage): void {
    this.chunks = [...this.chunks, toTrackLines(message)];
    const details = toSegmentDetails(message);
    this.details.push(details);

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

  /** One RGBA color per segment of a chunk (and one more for the last vertex), cached for as long as the chunk is. */
  segmentColors(chunkIndex: number, mode: Extract<ColorBy, 'speed' | 'month'>): Uint8Array | undefined {
    const chunk = this.chunks[chunkIndex];
    const details = this.details[chunkIndex];
    if (!chunk || !details) return undefined;

    let perChunk = this.segmentColorCache.get(mode);
    if (!perChunk) this.segmentColorCache.set(mode, (perChunk = []));
    return (perChunk[chunkIndex] ??= segmentColorBuffer(
      mode, details.sourceTimestamps, details.destinationTimestamps, details.distanceKm, chunk.length));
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
    this.spans = new Map();
    this.extent = null;
    this.segmentColorCache.clear();
  }
}
