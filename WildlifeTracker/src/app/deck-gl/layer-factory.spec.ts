import { describe, expect, it } from 'vitest';
import { createLayers, isTripsLayer, parseLayerId } from './layer-factory';
import { LayerType } from './layer-type';
import type { EventPoint, TrackLines } from './track-types';

/** Three connected segments for one animal: (0,0) to (1,0) to (2,1) to (3,1). */
const lines: TrackLines = {
  individualLocalIdentifier: 'A',
  length: 3,
  positions: { size: 2, value: new Float32Array([0, 0, 1, 0, 1, 0, 2, 1, 2, 1, 3, 1]) },
  times: new Float32Array([10, 11, 12, 13]),
  pointFilter: new Float32Array([10, 0, 11, 0, 12, 0]),
  pathKeeps: { indices: new Uint32Array(0), offsets: new Uint32Array(9) },
};
const DAY = 86_400_000;
const points: EventPoint[] = [
  { individual: 'A', location: [0, 0], timestamp: 0 },
  { individual: 'B', location: [1, 1], timestamp: 1 },
  { individual: 'B', location: [2, 2], timestamp: 5 * DAY },
];
const none = { path: {}, point: {}, aggregation: {} };

describe('createLayers', () => {
  it('draws the path layer as one path through every vertex', () => {
    const [layer] = createLayers(LayerType.Path, { chunks: [lines], points }, none);
    const data = (layer.props as unknown as { data: { startIndices: Uint32Array; attributes: { getPath: { value: Float32Array } } } }).data;

    expect(layer.id).toBe('PathLayer-0');
    expect([...data.startIndices]).toEqual([0]);
    expect([...data.attributes.getPath.value]).toEqual([0, 0, 1, 0, 2, 1, 3, 1]);
  });

  it('reuses the same path data for the same chunk', () => {
    const [first] = createLayers(LayerType.Path, { chunks: [lines], points }, none);
    const [second] = createLayers(LayerType.Path, { chunks: [lines], points }, none);
    expect(second.props.data).toBe(first.props.data);
  });

  it('hides the paths of hidden animals without removing their layers', () => {
    const [layer] = createLayers(LayerType.Path, { chunks: [lines], points, hidden: new Set(['A']) }, none);
    expect(layer.props.visible).toBe(false);
  });

  it('draws the contour layer from the points of the animals that are shown', () => {
    const [layer] = createLayers(LayerType.Contour, { chunks: [lines], points, hidden: new Set(['A']) }, none);
    expect(layer.id).toBe('ContourLayer-0');
    expect(layer.props.data).toEqual([points[1], points[2]]);
  });
});

describe('time window', () => {
  const props = (layer: { props: unknown }) => layer.props as { filterEnabled?: boolean; filterRange: [number, number]; data: unknown };

  it('leaves the track layers unfiltered without a window', () => {
    const [layer] = createLayers(LayerType.Arc, { chunks: [lines], points }, none);
    expect(props(layer).filterEnabled).toBeFalsy();
  });

  it('filters the track layers on the GPU, in days since 2000', () => {
    const start = Date.UTC(2000, 0, 11), end = Date.UTC(2000, 0, 13);
    const [layer] = createLayers(LayerType.Line, { chunks: [lines], points, window: [start, end] }, none);
    expect(props(layer).filterEnabled).toBe(true);
    expect(props(layer).filterRange).toEqual([10, 12]);
  });

  it('gives every track layer the time of each segment to filter on', () => {
    for (const type of [LayerType.Arc, LayerType.Line, LayerType.Path]) {
      const [layer] = createLayers(type, { chunks: [lines], points }, none);
      const data = props(layer).data as { attributes: { getFilterValue: { value: Float32Array } } };
      expect(data.attributes.getFilterValue.value).toBe(lines.times);
    }
  });

  it('filters the dots on their time and level of detail', () => {
    const [layer] = createLayers(LayerType.Scatterplot, { chunks: [lines], points, lod: 3 }, none);
    const p = props(layer) as unknown as { data: { attributes: { getFilterValue: { value: Float32Array; size: number } } }; filterRange: number[][] };
    expect(p.data.attributes.getFilterValue.value).toBe(lines.pointFilter);
    expect(p.data.attributes.getFilterValue.size).toBe(2);
    expect(p.filterRange[1]).toEqual([0, 3]);
  });

  it('feeds the aggregation layers only the points inside the window', () => {
    const [layer] = createLayers(LayerType.Contour, { chunks: [lines], points, window: [0, 2 * DAY] }, none);
    expect(layer.props.data).toEqual([points[0], points[1]]);
  });
});

describe('scatterplot colors', () => {
  const colorOf = (id: string) => (id === 'A' ? [[1, 2, 3, 255], [4, 5, 6, 255]] : [[7, 8, 9, 255], [7, 8, 9, 255]]) as never;

  it('colors the dots of each animal like its track', () => {
    const colors = { mode: 'individual' as const, of: colorOf, segments: () => undefined };
    const [layer] = createLayers(LayerType.Scatterplot, { chunks: [lines], points, colors }, none);
    expect((layer.props as unknown as { getFillColor: unknown }).getFillColor).toEqual([1, 2, 3, 255]);
  });

  it('ignores a single color saved by an earlier version of the panel', () => {
    const colors = { mode: 'individual' as const, of: colorOf, segments: () => undefined };
    const saved = { path: {}, point: { getFillColor: [255, 0, 0, 255] as [number, number, number, number] }, aggregation: {} };
    const [layer] = createLayers(LayerType.Scatterplot, { chunks: [lines], points, colors }, saved);
    expect((layer.props as unknown as { getFillColor: unknown }).getFillColor).toEqual([1, 2, 3, 255]);
  });

  it('adds a color for every dot when the mode has one', () => {
    const perSegment = new Uint8Array(16);
    const colors = { mode: 'speed' as const, of: colorOf, segments: () => perSegment };
    const [layer] = createLayers(LayerType.Scatterplot, { chunks: [lines], points, colors }, none);
    const data = layer.props.data as unknown as { attributes: { getFillColor: { value: Uint8Array } } };
    expect(data.attributes.getFillColor.value).toBe(perSegment);
  });
});

describe('parseLayerId', () => {
  it('reads the type and chunk index back', () => {
    expect(parseLayerId('PathLayer-12')).toEqual({ type: 'PathLayer', index: 12 });
  });
});

describe('trips layer', () => {
  const playback = { time: 1.5, trail: 2, times: () => new Float32Array([0, 1, 2, 3]), heads: [{ individual: 'A', position: [0, 0] as [number, number], state: 'active' as const }] };

  it('shows only the faint tracks until there is a clock', () => {
    const layers = createLayers(LayerType.Trips, { chunks: [lines], points }, none);
    expect(layers.map(layer => layer.id)).toEqual(['ghost-0']);
  });

  it('adds a trips layer per animal and a dot for every head once there is a clock', () => {
    const layers = createLayers(LayerType.Trips, { chunks: [lines], points, playback }, none);
    expect(layers.map(layer => layer.id)).toEqual(['ghost-0', 'TripsLayer-glow-0', 'TripsLayer-0', 'trip-heads']);
    const trips = layers.find(layer => layer.id === 'TripsLayer-0')!;
    const props = trips.props as unknown as { currentTime: number; trailLength: number; data: { attributes: { getTimestamps: { value: Float32Array } } } };
    expect(props.currentTime).toBe(1.5);
    expect(props.trailLength).toBe(2);
    expect([...props.data.attributes.getTimestamps.value]).toEqual([0, 1, 2, 3]);
  });

  it('keeps the data of a trips layer between clocks, so moving the clock uploads nothing', () => {
    const times = new Float32Array([0, 1, 2, 3]);
    const first = createLayers(LayerType.Trips, { chunks: [lines], points, playback: { ...playback, times: () => times } }, none);
    const second = createLayers(LayerType.Trips, { chunks: [lines], points, playback: { ...playback, time: 2, times: () => times } }, none);
    expect(second.find(layer => layer.id === 'TripsLayer-0')!.props.data).toBe(first.find(layer => layer.id === 'TripsLayer-0')!.props.data);
  });
});
