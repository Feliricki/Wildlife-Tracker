import { describe, expect, it } from 'vitest';
import { createLayers, parseLayerId } from './layer-factory';
import { LayerType } from './layer-type';
import type { EventPoint, TrackLines } from './track-types';

/** Three connected segments for one animal: (0,0) to (1,0) to (2,1) to (3,1). */
const lines: TrackLines = {
  individualLocalIdentifier: 'A',
  length: 3,
  positions: { size: 2, value: new Float32Array([0, 0, 1, 0, 1, 0, 2, 1, 2, 1, 3, 1]) },
};
const points: EventPoint[] = [
  { individual: 'A', location: [0, 0], timestamp: 0 },
  { individual: 'B', location: [1, 1], timestamp: 1 },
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
    expect(layer.props.data).toEqual([points[1]]);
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
