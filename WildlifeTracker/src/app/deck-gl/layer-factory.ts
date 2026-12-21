import { ArcLayer, LineLayer, PathLayer, ScatterplotLayer } from '@deck.gl/layers';
import { ContourLayer, HeatmapLayer, ScreenGridLayer } from '@deck.gl/aggregation-layers';
import type { Layer } from '@deck.gl/core';
import type { Color } from '@deck.gl/core';
import { ColorBy, ColorOf, isPerSegment } from './color-by';
import { colorsFor } from './individual-colors';
import { LAYER_DEFAULTS } from './layer-defaults';
import { LayerType, isAggregationLayer, layerCategory } from './layer-type';
import type { LayerOverrides } from './layer-control-change';
import type { EventPoint, TrackLines } from './track-types';

type RowRange = { startRow: number; endRow: number };

/** How the tracks are colored: one color per animal, or a color for every segment. */
export interface LayerColors {
  mode: ColorBy;
  of: ColorOf;
  /** Colors the user picked for single animals. */
  overrides: ReadonlyMap<string, Color>;
  /** One color per segment of a chunk, for the modes that have that. */
  segments: (chunkIndex: number) => Uint8Array | undefined;
}

interface LayerInput {
  chunks: TrackLines[];
  points: EventPoint[];
  lastAddedRows?: RowRange;
  /** Animals the user switched off in the legend. */
  hidden?: ReadonlySet<string>;
  colors?: LayerColors;
}

/** Layer ids are `<type>-<chunk index>`; the tooltip reads them back. */
function layerId(type: LayerType, index: number): string {
  return `${type}-${index}`;
}

export function parseLayerId(id: string): { type: string; index: number } {
  const separator = id.lastIndexOf('-');
  return { type: id.slice(0, separator), index: Number(id.slice(separator + 1)) };
}

export function createLayers(type: LayerType, input: LayerInput, overrides: LayerOverrides): Layer[] {
  const userOptions = overrides[layerCategory(type)];

  const hidden = input.hidden ?? new Set<string>();

  if (isAggregationLayer(type)) {
    // Hiding someone changes which points count, so the incremental update no longer applies.
    const points = visiblePoints(input.points, hidden);
    return [createAggregationLayer(type, points, hidden.size === 0 ? input.lastAddedRows : undefined, userOptions)];
  }
  // Hidden animals keep their layers (so picking indexes stay valid); the layers just aren't drawn.
  return input.chunks.map((chunk, index) =>
    createTrackLayer(type, chunk, index, { visible: !hidden.has(chunk.individualLocalIdentifier), ...userOptions }, input.colors));
}

function createTrackLayer(type: LayerType, lines: TrackLines, index: number, userOptions: object, colors?: LayerColors): Layer {
  const id = layerId(type, index);
  const pair = (colors?.of ?? colorsFor)(lines.individualLocalIdentifier);
  // A color for every segment, when the mode has one. These are binary attributes, which deck.gl prefers to the accessors below.
  const perSegment = colors !== undefined && isPerSegment(colors.mode) ? colors.segments(index) : undefined;
  switch (type) {
    case LayerType.Arc: {
      const [sourceColor, targetColor] = pair;
      return new ArcLayer({
        id,
        data: withColors(segmentEndpointsOf(lines), perSegment, ['getSourceColor', 'getTargetColor']),
        getSourceColor: sourceColor,
        getTargetColor: targetColor,
        colorFormat: 'RGBA',
        autoHighlight: true,
        pickable: true,
        ...LAYER_DEFAULTS[type],
        ...userOptions,
      });
    }
    case LayerType.Line: {
      const [color] = pair;
      return new LineLayer({
        id,
        data: withColors(segmentEndpointsOf(lines), perSegment, ['getColor']),
        getColor: color,
        colorFormat: 'RGBA',
        autoHighlight: true,
        pickable: true,
        ...LAYER_DEFAULTS[type],
        ...userOptions,
      });
    }
    case LayerType.Path: {
      const [color] = pair;
      return new PathLayer({
        id,
        data: withColors(pathOf(lines), perSegment, ['getColor']),
        getColor: color,
        colorFormat: 'RGBA',
        autoHighlight: true,
        pickable: true,
        ...LAYER_DEFAULTS[type],
        ...userOptions,
      });
    }
    case LayerType.Scatterplot: {
      // Without a mode of its own, the dots keep the single color from the Track style panel, unless the animal has its own.
      const own = colors === undefined || colors.mode === 'individual' ? colors?.overrides.get(lines.individualLocalIdentifier) : pair[0];
      return new ScatterplotLayer({
        id,
        data: withColors(pointsOf(lines), perSegment, ['getFillColor']),
        radiusScale: 30,
        autoHighlight: true,
        pickable: true,
        ...LAYER_DEFAULTS[type],
        ...userOptions,
        ...(own ? { getFillColor: own } : {}),
      });
    }
    default:
      throw new Error(`${type} is not a per-track layer`);
  }
}

function createAggregationLayer(type: LayerType, data: EventPoint[], rows: RowRange | undefined, userOptions: object): Layer {
  const id = layerId(type, 0);
  const dataDiff = rows === undefined ? undefined : () => [rows];

  switch (type) {
    case LayerType.Heatmap:
      return new HeatmapLayer<EventPoint>({
        id,
        data,
        getPosition: point => point.location,
        pickable: false,
        getWeight: 1,
        _dataDiff: dataDiff,
        ...LAYER_DEFAULTS[type],
        ...userOptions,
      });
    case LayerType.Contour:
      return new ContourLayer<EventPoint>({
        id,
        data,
        getPosition: point => point.location,
        getWeight: 1,
        pickable: false,
        ...LAYER_DEFAULTS[type],
        ...userOptions,
      });
    case LayerType.ScreenGrid:
      return new ScreenGridLayer<EventPoint>({
        id,
        data,
        getPosition: point => point.location,
        pickable: true,
        _dataDiff: dataDiff,
        ...LAYER_DEFAULTS[type],
        ...userOptions,
      });
    default:
      throw new Error(`${type} is not an aggregation layer`);
  }
}

const FLOAT32_BYTES = 4;

// deck.gl re-uploads a layer's buffers whenever its `data` object is a new reference. Rebuilding layers on every
// legend click or arriving chunk used to hand every chunk a fresh object, so each change re-uploaded all of them.
// A chunk never changes once received, so its data objects are built once and reused.
const segmentData = new WeakMap<TrackLines, ReturnType<typeof segmentEndpoints>>();
const pointData = new WeakMap<TrackLines, { length: number; attributes: { getPosition: ReturnType<typeof interleaved> } }>();

function segmentEndpointsOf(lines: TrackLines) {
  let data = segmentData.get(lines);
  if (data === undefined) segmentData.set(lines, (data = segmentEndpoints(lines)));
  return data;
}

function pointsOf(lines: TrackLines) {
  let data = pointData.get(lines);
  if (data === undefined) pointData.set(lines, (data = { length: lines.length, attributes: { getPosition: interleaved(lines, 0) } }));
  return data;
}

const pathData = new WeakMap<TrackLines, ReturnType<typeof path>>();

/** One continuous path through the whole chunk, so joints are drawn properly instead of as separate segments. */
function pathOf(lines: TrackLines) {
  let data = pathData.get(lines);
  if (data === undefined) pathData.set(lines, (data = path(lines)));
  return data;
}

/**
 * The chunk's segments share their end points (each one starts where the last ended), so the path is every
 * segment's start plus the end of the last one.
 */
function path(lines: TrackLines) {
  const { value } = lines.positions;
  const vertices = new Float32Array((lines.length + 1) * 2);
  for (let i = 0; i < lines.length; i++) {
    vertices[i * 2] = value[i * 4];
    vertices[i * 2 + 1] = value[i * 4 + 1];
  }
  const last = lines.length * 4;
  vertices[lines.length * 2] = value[last - 2];
  vertices[lines.length * 2 + 1] = value[last - 1];
  return {
    length: 1,
    startIndices: new Uint32Array([0]),
    attributes: { getPath: { value: vertices, size: 2 } },
  };
}

type ColorableData = { attributes: object };
const coloredData = new WeakMap<Uint8Array, WeakMap<object, object>>();

/**
 * The data with a color per segment added as binary attributes. The result is remembered for each pair of data and
 * colors, because a new data object would make deck.gl upload everything again.
 */
function withColors<T extends ColorableData>(data: T, colors: Uint8Array | undefined, names: string[]): T {
  if (colors === undefined) return data;
  let perData = coloredData.get(colors);
  if (!perData) coloredData.set(colors, (perData = new WeakMap()));
  let merged = perData.get(data) as T | undefined;
  if (merged === undefined) {
    const attribute = { value: colors, size: 4, normalized: true };
    merged = { ...data, attributes: { ...data.attributes, ...Object.fromEntries(names.map(name => [name, attribute])) } };
    perData.set(data, merged);
  }
  return merged;
}

let lastFilter: { points: EventPoint[]; hidden: string; result: EventPoint[] } | undefined;

/** The points of the animals that are shown. The same list comes back while neither the points nor the hidden set changed. */
function visiblePoints(points: EventPoint[], hidden: ReadonlySet<string>): EventPoint[] {
  if (hidden.size === 0) return points;
  const key = [...hidden].sort().join('\u0000');
  if (lastFilter?.points !== points || lastFilter.hidden !== key) {
    lastFilter = { points, hidden: key, result: points.filter(point => !hidden.has(point.individual)) };
  }
  return lastFilter.result;
}

/**
 * Each segment is two consecutive vertices in one flat position buffer, so the same buffer serves as both
 * the source and the target position, read with a stride of one segment and offset by one vertex.
 */
function segmentEndpoints(lines: TrackLines) {
  return {
    length: lines.length,
    attributes: {
      getSourcePosition: interleaved(lines, 0),
      getTargetPosition: interleaved(lines, 1),
    },
  };
}

function interleaved(lines: TrackLines, vertex: 0 | 1) {
  const { size, value } = lines.positions;
  const segmentBytes = size * 2 * FLOAT32_BYTES;
  return { value, size, stride: segmentBytes, offset: vertex * (segmentBytes / 2) };
}
