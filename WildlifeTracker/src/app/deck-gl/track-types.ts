import type * as GeoJSON from 'geojson';
import type { BinaryAttribute } from '@loaders.gl/schema';
import type { TrackRequest } from '../studies/track-request';

/** What the backend sends for each stretch of a track between two consecutive events. */
export interface TrackSegmentProperties {
  sourceTimestamp: bigint | number;
  destinationTimestamp: bigint | number;
  distanceKm: number;
  distanceTravelledKm: number;
  /** Metres, NaN when the study does not record it. */
  altitudeM: number;
  /** The tag's own ground speed in metres per second, NaN when not recorded. */
  groundSpeedMs: number;
}

export type TrackSegment = GeoJSON.Feature<GeoJSON.LineString, TrackSegmentProperties>;

/** One streamed batch of segments belonging to a single animal. */
export interface TrackChunk {
  segments: TrackSegment[];
  individualLocalIdentifier: string;
  /** How many segments the whole request comes to, for the progress display. */
  totalSegments: number;
}

/** Where an animal is during playback. */
export interface Head {
  individual: string;
  position: [longitude: number, latitude: number];
  /** On the move, not tracked yet, or tracked no more. */
  state: 'active' | 'before' | 'after';
}

/** A single event location, used by the aggregation layers. */
export interface EventPoint {
  individual: string;
  location: [number, number];
  timestamp: number;
}

/** Same shape as a loaders.gl binary attribute, but over a raw buffer so it can cross the worker boundary. */
export interface TransferableAttribute {
  size: number;
  value: ArrayBufferLike;
}

/** A chunk after the worker converted it to flat buffers. */
export interface TrackChunkMessage {
  type: 'TrackChunk';
  individualLocalIdentifier: string;
  /** Number of segments in the chunk. */
  length: number;
  totalSegments: number;
  positions: TransferableAttribute;
  sourceTimestamps: TransferableAttribute;
  /** The level of detail of each segment's start point (see point-lod.ts). */
  levels: ArrayBufferLike;
  /** Which vertices of the chunk's path to draw at each level of detail (see PathKeeps in point-lod.ts). */
  pathKeeps: { indices: ArrayBufferLike; offsets: ArrayBufferLike };
  /** What the tooltip of each segment shows. Every array has two values per segment, one for each vertex. */
  details: SegmentDetailsMessage;
}

/** Per-segment numbers for the tooltips, as flat buffers. */
export interface SegmentDetailsMessage {
  sourceTimestamps: TransferableAttribute;
  destinationTimestamps: TransferableAttribute;
  distanceKm: TransferableAttribute;
  distanceTravelledKm: TransferableAttribute;
  /** Left out when no segment of the chunk has a value. */
  altitudeM?: TransferableAttribute;
  groundSpeedMs?: TransferableAttribute;
}

/** The same numbers once they are back on the main thread. */
export interface SegmentDetails {
  sourceTimestamps: Float64Array;
  destinationTimestamps: Float64Array;
  distanceKm: Float64Array;
  distanceTravelledKm: Float64Array;
  altitudeM?: Float64Array;
  groundSpeedMs?: Float64Array;
}

/** Rendering input for the arc and line layers. */
export interface TrackLines {
  individualLocalIdentifier: string;
  length: number;
  positions: BinaryAttribute;
  /** The day each segment starts on (see time-filter.ts), plus the end of the last one, for the time window. */
  times: Float32Array;
  /** Time and level of detail of each segment's start point, two numbers per point, for the dots. */
  pointFilter: Float32Array;
  /** Which vertices of the path stay at each level of detail below the finest. */
  pathKeeps: { indices: Uint32Array; offsets: Uint32Array };
}

export type WorkerRequest =
  | { type: 'Stream'; request: TrackRequest; accessToken?: string }
  | { type: 'Cleanup' };

/** Why a stream failed, as far as the worker can tell. */
export type StreamErrorReason = 'connection' | 'unauthorized' | 'rejected' | 'server';

export type WorkerResponse =
  | TrackChunkMessage
  | { type: 'StreamEnded' }
  | { type: 'StreamError'; reason: StreamErrorReason; detail?: string };
