import { toEventPoints, toTrackLines } from './track-decoder';
import type { EventPoint, TrackChunkMessage, TrackLines } from './track-types';

/** Everything received from the stream so far, in the shapes the layers need. */
export class TrackStore {
  /** One entry per streamed chunk; each becomes its own arc/line/scatterplot layer. */
  chunks: TrackLines[] = [];
  /** Encoded tooltips, parallel to `chunks`. */
  private tooltips: ArrayBufferLike[][] = [];
  /** All event locations, for the aggregation layers. */
  points: EventPoint[] = [];
  /** Rows added by the last chunk, so aggregation layers can update only those. */
  lastAddedRows?: { startRow: number; endRow: number };

  individuals = new Set<string>();
  eventCount = 0;

  private readonly decoder = new TextDecoder();

  add(message: TrackChunkMessage): void {
    this.chunks = [...this.chunks, toTrackLines(message)];
    this.tooltips.push(message.tooltips);

    const startRow = this.points.length;
    // A new array each time: deck.gl only notices changed data when the reference changes.
    this.points = this.points.concat(toEventPoints(message));
    this.lastAddedRows = this.chunks.length > 1 ? { startRow, endRow: this.points.length } : undefined;

    this.individuals.add(message.individualLocalIdentifier);
    this.eventCount += message.length;
  }

  tooltip(chunkIndex: number, segmentIndex: number): string | undefined {
    const encoded = this.tooltips[chunkIndex]?.[segmentIndex];
    return encoded === undefined ? undefined : this.decoder.decode(new Uint8Array(encoded));
  }

  /** The box around every event, as [[west, south], [east, north]], or null with no events. */
  bounds(): [[number, number], [number, number]] | null {
    if (this.points.length === 0) return null;
    let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity;
    for (const { location: [lon, lat] } of this.points) {
      if (lon < west) west = lon;
      if (lon > east) east = lon;
      if (lat < south) south = lat;
      if (lat > north) north = lat;
    }
    return [[west, south], [east, north]];
  }

  get isEmpty(): boolean {
    return this.chunks.length === 0;
  }

  clear(): void {
    this.chunks = [];
    this.tooltips = [];
    this.points = [];
    this.lastAddedRows = undefined;
    this.individuals = new Set();
    this.eventCount = 0;
  }
}
