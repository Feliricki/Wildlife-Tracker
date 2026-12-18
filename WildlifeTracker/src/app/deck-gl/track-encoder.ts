import { geojsonToBinary } from '@loaders.gl/gis';
import type { BinaryAttribute } from '@loaders.gl/schema';
import type { TrackChunk, TrackChunkMessage, TrackSegmentProperties, TransferableAttribute } from './track-types';

type Encoded = [message: TrackChunkMessage, transfer: ArrayBufferLike[]];

/**
 * Turns a chunk of GeoJSON segments into flat buffers that deck.gl can use directly.
 * Runs in the worker; the returned buffers are meant to be transferred, not copied.
 */
export function encodeTrackChunk(chunk: TrackChunk): Encoded | null {
  if (chunk.segments.length === 0) return null;

  const { lines } = geojsonToBinary(chunk.segments);
  if (lines === undefined) return null;

  const tooltips = (lines.properties as Pick<TrackSegmentProperties, 'content'>[])
    .map(properties => TEXT_ENCODER.encode(properties.content).buffer);
  const positions = toTransferable(lines.positions);
  const sourceTimestamps = toTransferable(lines.numericProps['sourceTimestamp']);

  const message: TrackChunkMessage = {
    type: 'TrackChunk',
    individualLocalIdentifier: chunk.individualLocalIdentifier,
    length: chunk.segments.length,
    positions,
    sourceTimestamps,
    tooltips,
  };
  return [message, [positions.value, sourceTimestamps.value, ...tooltips]];
}

const TEXT_ENCODER = new TextEncoder();

function toTransferable(attribute: BinaryAttribute): TransferableAttribute {
  return { size: attribute.size, value: attribute.value.buffer };
}
