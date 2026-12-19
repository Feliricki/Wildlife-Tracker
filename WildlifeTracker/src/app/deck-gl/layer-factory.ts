import { ArcLayer, LineLayer, ScatterplotLayer } from '@deck.gl/layers';
import { HeatmapLayer, ScreenGridLayer } from '@deck.gl/aggregation-layers';
import type { Layer } from '@deck.gl/core';
import { colorsFor } from './individual-colors';
import { LAYER_DEFAULTS } from './layer-defaults';
import { LayerType, isAggregationLayer, layerCategory } from './layer-type';
import type { LayerOverrides } from './layer-control-change';
import type { EventPoint, TrackLines } from './track-types';

type RowRange = { startRow: number; endRow: number };

interface LayerInput {
  chunks: TrackLines[];
  points: EventPoint[];
  lastAddedRows?: RowRange;
  /** Animals the user switched off in the legend. */
  hidden?: ReadonlySet<string>;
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
    const points = hidden.size === 0 ? input.points : input.points.filter(point => !hidden.has(point.individual));
    return [createAggregationLayer(type, points, hidden.size === 0 ? input.lastAddedRows : undefined, userOptions)];
  }
  // Hidden animals keep their layers (so picking indexes stay valid); the layers just aren't drawn.
  return input.chunks.map((chunk, index) =>
    createTrackLayer(type, chunk, index, { visible: !hidden.has(chunk.individualLocalIdentifier), ...userOptions }));
}

function createTrackLayer(type: LayerType, lines: TrackLines, index: number, userOptions: object): Layer {
  const id = layerId(type, index);
  switch (type) {
    case LayerType.Arc: {
      const [sourceColor, targetColor] = colorsFor(lines.individualLocalIdentifier);
      return new ArcLayer({
        id,
        data: segmentEndpoints(lines),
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
      const [color] = colorsFor(lines.individualLocalIdentifier);
      return new LineLayer({
        id,
        data: segmentEndpoints(lines),
        getColor: color,
        colorFormat: 'RGBA',
        autoHighlight: true,
        pickable: true,
        ...LAYER_DEFAULTS[type],
        ...userOptions,
      });
    }
    case LayerType.Scatterplot:
      return new ScatterplotLayer({
        id,
        data: {
          length: lines.length,
          attributes: { getPosition: interleaved(lines, 0) },
        },
        radiusScale: 30,
        autoHighlight: true,
        pickable: true,
        ...LAYER_DEFAULTS[type],
        ...userOptions,
      });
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
