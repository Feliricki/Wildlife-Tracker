import type * as GeoJSON from 'geojson';
import type { BinaryAttribute } from '@loaders.gl/schema';
import type { TrackRequest } from '../studies/track-request';

/** What the backend sends for each stretch of a track between two consecutive events. */
export interface TrackSegmentProperties {
  sourceTimestamp: bigint | number;
  destinationTimestamp: bigint | number;
  /** Tooltip HTML, built by the backend. */
  content: string;
  distanceKm: number;
  distanceTravelledKm: number;
}

export type TrackSegment = GeoJSON.Feature<GeoJSON.LineString, TrackSegmentProperties>;

/** One streamed batch of segments belonging to a single animal. */
export interface TrackChunk {
  segments: TrackSegment[];
  individualLocalIdentifier: string;
}

/** A single event location, used by the aggregation layers. */
export interface EventPoint {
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
  positions: TransferableAttribute;
  sourceTimestamps: TransferableAttribute;
  /** One UTF-8 encoded tooltip per segment. */
  tooltips: ArrayBufferLike[];
}

/** Rendering input for the arc and line layers. */
export interface TrackLines {
  individualLocalIdentifier: string;
  length: number;
  positions: BinaryAttribute;
}

export type WorkerRequest =
  | { type: 'Stream'; request: TrackRequest; accessToken?: string }
  | { type: 'Cleanup' };

export type WorkerResponse = TrackChunkMessage | { type: 'StreamEnded' } | { type: 'StreamError' };
