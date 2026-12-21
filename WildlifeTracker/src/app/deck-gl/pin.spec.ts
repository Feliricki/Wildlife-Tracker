import { describe, expect, it } from 'vitest';
import { pinFor } from './pin';
import type { SegmentInfo, TrackStore, TrailInfo } from './track-store';

const segment: SegmentInfo = { individual: 'A', from: [0, 0], to: [1, 1], startMs: 0, endMs: 1000, distanceKm: 2, distanceTravelledKm: 5 };
const trail: TrailInfo = { individual: 'A', from: [0, 0], to: [3, 3], startMs: 0, endMs: 5000, distanceKm: 9 };
const store = { segment: () => segment, trail: () => trail } as unknown as TrackStore;
const pick = (id: string, index = 0) => ({ layer: { id }, index }) as never;

describe('pinFor', () => {
  it('pins the segment under an arc or a line', () => {
    expect(pinFor(pick('ArcLayer-2', 4), store)).toEqual({ kind: 'segment', segment });
    expect(pinFor(pick('LineLayer-0'), store)?.kind).toBe('segment');
  });

  it('pins the whole stretch for paths and trips', () => {
    expect(pinFor(pick('PathLayer-1'), store)).toEqual({ kind: 'trail', trail });
    expect(pinFor(pick('TripsLayer-1'), store)?.kind).toBe('trail');
  });

  it('pins nothing for empty space, dots and aggregations', () => {
    expect(pinFor(pick('ArcLayer-0', -1), store)).toBeNull();
    expect(pinFor({ layer: null, index: -1 } as never, store)).toBeNull();
    expect(pinFor(pick('ScatterplotLayer-0'), store)).toBeNull();
    expect(pinFor(pick('HeatmapLayer-0'), store)).toBeNull();
  });
});
