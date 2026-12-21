import { geojsonToBinary } from '@loaders.gl/gis';
import type { BinaryAttribute } from '@loaders.gl/schema';
import type { PointLod } from './point-lod';
import type { TrackChunk, TrackChunkMessage, TransferableAttribute } from './track-types';

type Encoded = [message: TrackChunkMessage, transfer: ArrayBufferLike[]];

/**
 * Turns a chunk of GeoJSON segments into flat buffers that deck.gl can use directly.
 * Runs in the worker; the returned buffers are meant to be transferred, not copied.
 */
export function encodeTrackChunk(chunk: TrackChunk, lod: PointLod): Encoded | null {
  if (chunk.segments.length === 0) return null;

  const { lines } = geojsonToBinary(chunk.segments);
  if (lines === undefined) return null;

  const positions = toTransferable(lines.positions);
  const sourceTimestamps = toTransferable(lines.numericProps['sourceTimestamp']);
  const levels = lod.levels(new Float32Array(positions.value), chunk.segments.length);
  const details = {
    sourceTimestamps,
    destinationTimestamps: toTransferable(lines.numericProps['destinationTimestamp']),
    distanceKm: toTransferable(lines.numericProps['distanceKm']),
    distanceTravelledKm: toTransferable(lines.numericProps['distanceTravelledKm']),
  };

  const message: TrackChunkMessage = {
    type: 'TrackChunk',
    individualLocalIdentifier: chunk.individualLocalIdentifier,
    length: chunk.segments.length,
    totalSegments: chunk.totalSegments,
    positions,
    sourceTimestamps,
    levels: levels.buffer,
    details,
  };
  return [message, [
    positions.value,
    levels.buffer,
    details.sourceTimestamps.value,
    details.destinationTimestamps.value,
    details.distanceKm.value,
    details.distanceTravelledKm.value,
  ]];
}

function toTransferable(attribute: BinaryAttribute): TransferableAttribute {
  return { size: attribute.size, value: attribute.value.buffer };
}
