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
    sourceTimestamps: attribute(two), levels: new Uint8Array(segments).buffer, pathKeeps: { indices: new Uint32Array(0).buffer, offsets: new Uint32Array(9).buffer },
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

describe('TrackStore.spans', () => {
  it('keeps the first and last event of each animal and of everyone', () => {
    const store = new TrackStore();
    const timed = (individual: string, start: number, end: number): TrackChunkMessage => {
      const message = chunk(individual, 0, 1);
      const times = (value: number) => ({ size: 1, value: new Float64Array([value, value]).buffer });
      return { ...message, sourceTimestamps: times(start), details: { ...message.details, sourceTimestamps: times(start), destinationTimestamps: times(end) } };
    };
    store.add(timed('a', 100, 200));
    store.add(timed('a', 200, 300));
    store.add(timed('b', 50, 120));
    expect(store.spans.get('a')).toEqual({ start: 100, end: 300 });
    expect(store.spans.get('b')).toEqual({ start: 50, end: 120 });
    expect(store.extent).toEqual({ start: 50, end: 300 });
  });
});

const HOUR = 3_600_000;

/** Like chunk(), but segment i runs from hour `first + i` to hour `first + i + 1`. */
function timed(individual: string, west: number, first: number, segments = 2): TrackChunkMessage {
  const message = chunk(individual, west, segments);
  const source = new Float64Array(segments * 2);
  const destination = new Float64Array(segments * 2);
  for (let i = 0; i < segments; i++) {
    source.fill((first + i) * HOUR, i * 2, i * 2 + 2);
    destination.fill((first + i + 1) * HOUR, i * 2, i * 2 + 2);
  }
  return { ...message, sourceTimestamps: { size: 1, value: source.buffer }, details: { ...message.details, sourceTimestamps: { size: 1, value: source.buffer }, destinationTimestamps: { size: 1, value: destination.buffer } } };
}

describe('TrackStore.headsAt', () => {
  it('puts an animal on the move between the events around the time', () => {
    const store = new TrackStore();
    store.add(timed('a', 0, 0, 2));
    const [head] = store.headsAt(1.5 * HOUR);
    expect(head).toEqual({ individual: 'a', position: [1.5, 10], state: 'active' });
  });

  it('holds animals that are not tracked yet at their first event, and finished ones at their last', () => {
    const store = new TrackStore();
    store.add(timed('early', 0, 0, 2));
    store.add(timed('late', 50, 10, 2));
    const heads = Object.fromEntries(store.headsAt(5 * HOUR).map(head => [head.individual, head]));
    expect(heads['early']).toEqual({ individual: 'early', position: [2, 10], state: 'after' });
    expect(heads['late']).toEqual({ individual: 'late', position: [50, 10], state: 'before' });
  });

  it('leaves out hidden animals', () => {
    const store = new TrackStore();
    store.add(timed('a', 0, 0));
    store.add(timed('b', 5, 0));
    expect(store.headsAt(HOUR, new Set(['a'])).map(head => head.individual)).toEqual(['b']);
  });

  it('counts the vertices of a path in hours from the origin', () => {
    const store = new TrackStore();
    store.add(timed('a', 0, 3, 2));
    expect([...store.tripTimes(0, 3 * HOUR)!]).toEqual([0, 1, 2]);
    expect([...store.tripTimes(0, 2 * HOUR)!]).toEqual([1, 2, 3]);
  });
});
