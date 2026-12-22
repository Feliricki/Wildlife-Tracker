import { filterTimes } from './time-filter';
import type { EventPoint, SegmentDetails, TrackChunkMessage, TrackLines } from './track-types';

export function toTrackLines(message: TrackChunkMessage): TrackLines {
  const times = filterTimes(
    new Float64Array(message.sourceTimestamps.value), new Float64Array(message.details.destinationTimestamps.value), message.length);
  const levels = new Uint8Array(message.levels);
  const pointFilter = new Float32Array(message.length * 2);
  for (let i = 0; i < message.length; i++) {
    pointFilter[i * 2] = times[i];
    pointFilter[i * 2 + 1] = levels[i];
  }
  return {
    individualLocalIdentifier: message.individualLocalIdentifier,
    length: message.length,
    positions: { size: message.positions.size, value: new Float32Array(message.positions.value) },
    times,
    pointFilter,
    pathKeeps: { indices: new Uint32Array(message.pathKeeps.indices), offsets: new Uint32Array(message.pathKeeps.offsets) },
  };
}

/** One point per segment, taken from where the segment starts. */
export function toEventPoints(message: TrackChunkMessage): EventPoint[] {
  const positions = new Float32Array(message.positions.value);
  const timestamps = new Float64Array(message.sourceTimestamps.value);

  const points: EventPoint[] = [];
  for (let i = 0; i < message.length; i++) {
    // Each segment is two vertices of two coordinates, hence four numbers per segment.
    points.push({ individual: message.individualLocalIdentifier, location: [positions[i * 4], positions[i * 4 + 1]], timestamp: timestamps[i * 2] });
  }
  return points;
}

export function toSegmentDetails(message: TrackChunkMessage): SegmentDetails {
  const { details } = message;
  return {
    sourceTimestamps: new Float64Array(details.sourceTimestamps.value),
    destinationTimestamps: new Float64Array(details.destinationTimestamps.value),
    distanceKm: new Float64Array(details.distanceKm.value),
    distanceTravelledKm: new Float64Array(details.distanceTravelledKm.value),
    altitudeM: details.altitudeM ? new Float64Array(details.altitudeM.value) : undefined,
    groundSpeedMs: details.groundSpeedMs ? new Float64Array(details.groundSpeedMs.value) : undefined,
  };
}
