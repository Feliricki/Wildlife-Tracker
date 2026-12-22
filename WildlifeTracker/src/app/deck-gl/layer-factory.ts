import { ArcLayer, LineLayer, PathLayer, ScatterplotLayer } from '@deck.gl/layers';
import { TripsLayer } from '@deck.gl/geo-layers';
import { ContourLayer, HeatmapLayer, HexagonLayer, ScreenGridLayer } from '@deck.gl/aggregation-layers';
import { DataFilterExtension } from '@deck.gl/extensions';
import type { Layer } from '@deck.gl/core';
import { ColorBy, ColorOf, isPerSegment } from './color-by';
import { colorsFor } from './individual-colors';
import { LAYER_DEFAULTS } from './layer-defaults';
import { LayerType, isAggregationLayer, layerCategory } from './layer-type';
import { MAX_LOD_LEVEL } from './point-lod';
import { TimeWindow, filterRange } from './time-filter';
import type { LayerOverrides } from './layer-control-change';
import type { EventPoint, Head, TrackLines } from './track-types';

type RowRange = { startRow: number; endRow: number };

/** How the tracks are colored: one color per animal, or a color for every segment. */
export interface LayerColors {
  mode: ColorBy;
  of: ColorOf;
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
  /** Only what happened inside it is drawn. Null draws everything. */
  window?: TimeWindow | null;
  /** The highest level of detail the dots are drawn at, from the map's zoom (see point-lod.ts). Everything when absent. */
  lod?: number;
  /** A size for the hexagons that suits the map's extent, used until the user picks one. */
  hexagonRadius?: number;
  /** Playback, for the trips layer. Without it the trips layer shows only the faint tracks. */
  playback?: TripsPlayback;
}

/** What the trips layer needs to draw one moment. Times are in trip units (see trip-units.ts). */
export interface TripsPlayback {
  time: number;
  trail: number;
  /** When each vertex of a chunk's path is reached. */
  times: (chunkIndex: number) => Float32Array | undefined;
  heads: Head[];
}

/** The GPU filter that hides what lies outside the time window. Changing the window only changes a uniform. */
const TIME_FILTER = new DataFilterExtension({ filterSize: 1 });

// Attaching the extension costs every layer an attribute and shader work, so it waits until a window is first used.
let filterUsed = false;

/** The dots filter on time and on level of detail, two values each, so they use their own extension. */
const POINT_FILTER = new DataFilterExtension({ filterSize: 2 });

function pointFilter(window: TimeWindow | null | undefined, lod: number | undefined) {
  const [from, to] = filterRange(window ?? null);
  return { extensions: [POINT_FILTER], filterEnabled: true, filterRange: [[from, to], [0, lod ?? MAX_LOD_LEVEL]] };
}

// Path layers can't take the extension after they exist (their filter values never arrive and everything is hidden),
// so they always carry it. Lines and arcs pick it up later without trouble.
function timeFilter(window: TimeWindow | null | undefined, always: boolean) {
  if (window == null && !filterUsed && !always) return {};
  filterUsed = true;
  return { extensions: [TIME_FILTER], filterEnabled: window != null, filterRange: filterRange(window ?? null) };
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

  if (type === LayerType.Trips) return createTripLayers(input, hidden, userOptions);

  if (isAggregationLayer(type)) {
    // Hiding someone changes which points count, so the incremental update no longer applies.
    const points = visiblePoints(input.points, hidden, input.window ?? null);
    return [createAggregationLayer(type, points, hidden.size === 0 && !input.window ? input.lastAddedRows : undefined, userOptions, input.hexagonRadius)];
  }
  // Hidden animals keep their layers (so picking indexes stay valid); the layers just aren't drawn.
  return input.chunks.map((chunk, index) =>
    createTrackLayer(type, chunk, index, { visible: !hidden.has(chunk.individualLocalIdentifier), ...timeFilter(input.window, type === LayerType.Path), ...userOptions }, input.colors, input));
}

const TRIPS_ID = 'TripsLayer';
const GHOST_ID = 'ghost';
export const HEADS_ID = 'trip-heads';
export const PIN_ID = 'pinned';

/** Ids of the trips layers start with this; the controller moves the clock by cloning exactly those. */
export function isTripsLayer(layer: { id: string }): boolean {
  return layer.id.startsWith(`${TRIPS_ID}-`);
}

const ghostAlpha = 28;

/**
 * A trips layer whose trail dies away slowly: the layer fades the tail linearly, and this multiplies the fade in once more,
 * so the head stays bright and the rest thins out smoothly into nothing.
 */
class FadingTripsLayer extends TripsLayer {
  static override layerName = 'FadingTripsLayer';

  override getShaders() {
    const shaders = super.getShaders();
    return { ...shaders, inject: { ...(shaders.inject ?? {}), 'fs:#main-end': 'fragColor.a *= vTime;' } };
  }
}
const tripData = new WeakMap<Float32Array, object>();

/**
 * Playback: every animal's whole track faintly underneath, the part just travelled over it, and a dot where each animal is.
 * Only the stretch of path near the clock is drawn bright (the layer discards the rest), so it costs little to move the clock.
 */
function createTripLayers(input: LayerInput, hidden: ReadonlySet<string>, userOptions: object): Layer[] {
  const { colors, playback } = input;
  const layers: Layer[] = [];

  input.chunks.forEach((chunk, index) => {
    const [color] = (colors?.of ?? colorsFor)(chunk.individualLocalIdentifier);
    layers.push(new PathLayer({
      id: `${GHOST_ID}-${index}`,
      data: pathOf(chunk, input.lod ?? MAX_LOD_LEVEL),
      getColor: [color[0], color[1], color[2], ghostAlpha],
      colorFormat: 'RGBA',
      widthUnits: 'pixels',
      widthScale: 1,
      widthMinPixels: 1,
      _pathType: 'open',
      pickable: false,
      visible: !hidden.has(chunk.individualLocalIdentifier),
      ...(timeFilter(input.window, true) as object),
    }));
  });

  if (playback) {
    input.chunks.forEach((chunk, index) => {
      const times = playback.times(index);
      if (times === undefined) return;
      const [color] = (colors?.of ?? colorsFor)(chunk.individualLocalIdentifier);
      const perSegment = colors !== undefined && isPerSegment(colors.mode) ? colors.segments(index) : undefined;

      let data = tripData.get(times) as { attributes: object } | undefined;
      if (data === undefined) {
        const path = pathOf(chunk, MAX_LOD_LEVEL);
        tripData.set(times, (data = { ...path, attributes: { ...path.attributes, getTimestamps: { value: times, size: 1 } } }));
      }
      layers.push(new FadingTripsLayer({
        id: layerId(LayerType.Trips, index),
        data: withColors(data as ReturnType<typeof path>, perSegment, ['getColor']),
        getColor: color,
        colorFormat: 'RGBA',
        currentTime: playback.time,
        trailLength: playback.trail,
        autoHighlight: false,
        pickable: true,
        _pathType: 'open',
        ...LAYER_DEFAULTS[LayerType.Trips],
        ...userOptions,
        visible: !hidden.has(chunk.individualLocalIdentifier),
      }));
    });
    layers.push(createHeads(playback.heads, colors?.of ?? colorsFor));
  }
  return layers;
}

/** White rings on the ends of the pinned segment (or stretch), so it is clear what the card is about. */
export function createPinLayer(pinned: { kind: 'segment'; segment: { from: [number, number]; to: [number, number] } } | { kind: 'trail'; trail: { from: [number, number]; to: [number, number] } }): Layer {
  const { from, to } = pinned.kind === 'segment' ? pinned.segment : pinned.trail;
  return new ScatterplotLayer<[number, number]>({
    id: PIN_ID,
    data: [from, to],
    pickable: false,
    stroked: true,
    filled: false,
    radiusUnits: 'pixels',
    lineWidthUnits: 'pixels',
    getPosition: position => position,
    getRadius: 9,
    getLineColor: [255, 255, 255, 240],
    getLineWidth: 2,
  });
}

/** A dot for every animal: bright and large while on the move, a faint ring where it waits or rests. */
export function createHeads(heads: Head[], colorOf: ColorOf): Layer {
  return new ScatterplotLayer<Head>({
    id: HEADS_ID,
    data: heads,
    pickable: false,
    stroked: true,
    radiusUnits: 'pixels',
    lineWidthUnits: 'pixels',
    getPosition: head => head.position,
    getRadius: head => (head.state === 'active' ? 6 : 4),
    getFillColor: head => {
      const [r, g, b] = colorOf(head.individual)[0];
      return head.state === 'active' ? [r, g, b, 255] : [r, g, b, 60];
    },
    getLineColor: head => (head.state === 'active' ? [255, 255, 255, 230] : [255, 255, 255, 110]),
    getLineWidth: head => (head.state === 'active' ? 1.5 : 1),
  });
}

function createTrackLayer(type: LayerType, lines: TrackLines, index: number, userOptions: object, colors?: LayerColors, input?: LayerInput): Layer {
  const id = layerId(type, index);
  const lod = input?.lod ?? MAX_LOD_LEVEL;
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
        data: withColors(pathOf(lines, lod), perSegment && thinned(perSegment, lines, lod), ['getColor']),
        // Each chunk is one open path, so deck.gl needn't check whether it closes into a loop.
        _pathType: 'open',
        getColor: color,
        colorFormat: 'RGBA',
        autoHighlight: true,
        pickable: true,
        ...LAYER_DEFAULTS[type],
        ...userOptions,
      });
    }
    case LayerType.Scatterplot: {
      // The dots are colored like the tracks. A single color saved by an earlier version of the Track style panel is ignored.
      const { getFillColor: _saved, ...options } = userOptions as Record<string, unknown>;
      return new ScatterplotLayer({
        id,
        data: withColors(pointsOf(lines), perSegment, ['getFillColor']),
        radiusScale: 30,
        autoHighlight: true,
        pickable: true,
        ...LAYER_DEFAULTS[type],
        ...options,
        ...pointFilter(input?.window, input?.lod),
        getFillColor: pair[0],
      });
    }
    default:
      throw new Error(`${type} is not a per-track layer`);
  }
}

function createAggregationLayer(type: LayerType, data: EventPoint[], rows: RowRange | undefined, userOptions: object, hexagonRadius?: number): Layer {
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
    case LayerType.Hexagon: {
      const options = { ...LAYER_DEFAULTS[type], ...(hexagonRadius === undefined ? {} : { radius: hexagonRadius }), ...userOptions } as { radius: number };
      return new HexagonLayer<EventPoint>({
        id,
        data,
        getPosition: point => point.location,
        pickable: false,
        ...options,
        // The fullest bin always stands three hexagons high, however many events there are or how far the map is zoomed out; the Height control scales that.
        elevationRange: [0, options.radius * 3],
      });
    }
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
const pointData = new WeakMap<TrackLines, { length: number; attributes: { getPosition: ReturnType<typeof interleaved>; getFilterValue: { value: Float32Array; size: number } } }>();

function segmentEndpointsOf(lines: TrackLines) {
  let data = segmentData.get(lines);
  if (data === undefined) segmentData.set(lines, (data = segmentEndpoints(lines)));
  return data;
}

function pointsOf(lines: TrackLines) {
  let data = pointData.get(lines);
  if (data === undefined) pointData.set(lines, (data = { length: lines.length, attributes: { getPosition: interleaved(lines, 0), getFilterValue: { value: lines.pointFilter, size: 2 } } }));
  return data;
}

const pathData = new WeakMap<TrackLines, ReturnType<typeof path>[]>();

/**
 * One continuous path through the whole chunk, so joints are drawn properly instead of as separate segments.
 * Zoomed out, only the vertices that matter at that zoom are kept (see PathKeeps); each level is built when first needed.
 */
function pathOf(lines: TrackLines, level: number) {
  let levels = pathData.get(lines);
  if (levels === undefined) pathData.set(lines, (levels = []));
  return (levels[level] ??= path(lines, keptAt(lines, level)));
}

/** The vertices drawn at a level, or undefined for all of them. */
function keptAt(lines: TrackLines, level: number): Uint32Array | undefined {
  if (level >= MAX_LOD_LEVEL) return undefined;
  const { indices, offsets } = lines.pathKeeps;
  return indices.subarray(offsets[level], offsets[level + 1]);
}

const thinnedColors = new WeakMap<Uint8Array, (Uint8Array | undefined)[]>();

/** The colors of the vertices that are kept at a level. The same array comes back for the same colors and level. */
function thinned(colors: Uint8Array, lines: TrackLines, level: number): Uint8Array {
  const kept = keptAt(lines, level);
  if (kept === undefined) return colors;
  let levels = thinnedColors.get(colors);
  if (levels === undefined) thinnedColors.set(colors, (levels = []));
  if (levels[level] === undefined) {
    const picked = new Uint8Array(kept.length * 4);
    kept.forEach((vertex, i) => picked.set(colors.subarray(vertex * 4, vertex * 4 + 4), i * 4));
    levels[level] = picked;
  }
  return levels[level]!;
}

/**
 * The chunk's segments share their end points (each one starts where the last ended), so the path is every
 * segment's start plus the end of the last one.
 */
function path(lines: TrackLines, kept?: Uint32Array) {
  const { value } = lines.positions;
  const count = kept?.length ?? lines.length + 1;
  const vertices = new Float32Array(count * 2);
  const times = kept === undefined ? lines.times : new Float32Array(count);
  const last = lines.length * 4;
  for (let i = 0; i < count; i++) {
    const vertex = kept === undefined ? i : kept[i];
    const atEnd = vertex === lines.length;
    vertices[i * 2] = atEnd ? value[last - 2] : value[vertex * 4];
    vertices[i * 2 + 1] = atEnd ? value[last - 1] : value[vertex * 4 + 1];
    if (kept !== undefined) times[i] = lines.times[vertex];
  }
  return {
    length: 1,
    startIndices: new Uint32Array([0]),
    attributes: { getPath: { value: vertices, size: 2 }, getFilterValue: { value: times, size: 1 } },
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

let lastFilter: { points: EventPoint[]; key: string; result: EventPoint[] } | undefined;

/**
 * The points of the animals that are shown and that fall inside the time window. The same list comes back while neither
 * the points nor the hidden set nor the window changed, so the layer doesn't aggregate again for nothing.
 */
function visiblePoints(points: EventPoint[], hidden: ReadonlySet<string>, window: TimeWindow | null): EventPoint[] {
  if (hidden.size === 0 && window === null) return points;
  const key = `${[...hidden].sort().join('\u0000')}|${window?.join(',') ?? ''}`;
  if (lastFilter?.points !== points || lastFilter.key !== key) {
    const inside = (time: number) => window === null || (time >= window[0] && time <= window[1]);
    lastFilter = { points, key, result: points.filter(point => !hidden.has(point.individual) && inside(point.timestamp)) };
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
      getFilterValue: { value: lines.times, size: 1 },
    },
  };
}

function interleaved(lines: TrackLines, vertex: 0 | 1) {
  const { size, value } = lines.positions;
  const segmentBytes = size * 2 * FLOAT32_BYTES;
  return { value, size, stride: segmentBytes, offset: vertex * (segmentBytes / 2) };
}
