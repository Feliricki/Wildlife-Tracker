import { describe, expect, it } from 'vitest';
import { TrackStore } from './track-store';
import type { TrackChunkMessage } from './track-types';

/** A chunk of straight, unit-length segments for one animal, starting at the given longitude. */
function chunk(individual: string, west: number, segments = 2): TrackChunkMessage {
  const positions = new Float32Array(segments * 4);
  for (let i = 0; i < segments; i++) positions.set([west + i, 10, west + i + 1, 10], i * 4);
  const two = new Float64Array(segments * 2);
  const attribute = (value: Float64Array) => ({ size: 1, value: value.buffer });
  return {
    type: 'TrackChunk', individualLocalIdentifier: individual, length: segments, totalSegments: segments,
    positions: { size: 2, value: positions.buffer },
    sourceTimestamps: attribute(two),
    details: {
      sourceTimestamps: attribute(two), destinationTimestamps: attribute(two),
      distanceKm: attribute(two), distanceTravelledKm: attribute(two),
    },
  };
}

describe('TrackStore.bounds', () => {
  it('frames every animal by default', () => {
    const store = new TrackStore();
    store.add(chunk('a', 0));
    store.add(chunk('b', 50));
    expect(store.bounds()).toEqual([[0, 10], [51, 10]]);
  });

  it('leaves out hidden animals', () => {
    const store = new TrackStore();
    store.add(chunk('a', 0));
    store.add(chunk('b', 50));
    expect(store.bounds(new Set(['a']))).toEqual([[50, 10], [51, 10]]);
  });

  it('has nothing to frame when everyone is hidden or nothing is loaded', () => {
    const store = new TrackStore();
    expect(store.bounds()).toBeNull();
    store.add(chunk('a', 0));
    expect(store.bounds(new Set(['a']))).toBeNull();
  });
});
