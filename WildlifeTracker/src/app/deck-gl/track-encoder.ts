import { geojsonToBinary } from '@loaders.gl/gis';
import type { BinaryAttribute } from '@loaders.gl/schema';
import { PointLod, pathKeeps } from './point-lod';
import type { SegmentDetailsMessage, TrackChunk, TrackChunkMessage, TransferableAttribute } from './track-types';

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
  const floats = new Float32Array(positions.value);
  const levels = lod.levels(floats, chunk.segments.length);
  const keeps = pathKeeps(floats, chunk.segments.length);
  const details: SegmentDetailsMessage = {
    sourceTimestamps,
    destinationTimestamps: toTransferable(lines.numericProps['destinationTimestamp']),
    distanceKm: toTransferable(lines.numericProps['distanceKm']),
    distanceTravelledKm: toTransferable(lines.numericProps['distanceTravelledKm']),
  };

  // Only studies that record them have these; the others would only carry a column of NaN.
  for (const key of ['altitudeM', 'groundSpeedMs'] as const) {
    const column = lines.numericProps[key];
    if (column !== undefined && column.value.some(Number.isFinite)) details[key] = toTransferable(column);
  }

  const message: TrackChunkMessage = {
    type: 'TrackChunk',
    individualLocalIdentifier: chunk.individualLocalIdentifier,
    length: chunk.segments.length,
    totalSegments: chunk.totalSegments,
    positions,
    sourceTimestamps,
    levels: levels.buffer,
    pathKeeps: { indices: keeps.indices.buffer, offsets: keeps.offsets.buffer },
    details,
  };
  return [message, [
    positions.value,
    levels.buffer,
    keeps.indices.buffer,
    keeps.offsets.buffer,
    details.sourceTimestamps.value,
    details.destinationTimestamps.value,
    details.distanceKm.value,
    details.distanceTravelledKm.value,
    ...(details.altitudeM ? [details.altitudeM.value] : []),
    ...(details.groundSpeedMs ? [details.groundSpeedMs.value] : []),
  ]];
}

function toTransferable(attribute: BinaryAttribute): TransferableAttribute {
  return { size: attribute.size, value: attribute.value.buffer };
}
