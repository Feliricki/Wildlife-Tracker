import type { PickingInfo } from '@deck.gl/core';
import { LayerType } from './layer-type';
import { parseLayerId } from './layer-factory';
import type { TrackStore } from './track-store';

/** Returns the tooltip HTML for whatever is under the cursor, or null for nothing. */
export function renderTooltip(info: PickingInfo, store: TrackStore): { html: string } | null {
  if (!info.layer || info.index === -1) return null;

  const { type, index: chunkIndex } = parseLayerId(info.layer.id);
  const html = tooltipHtml(type, info, chunkIndex, store);
  return html === undefined ? null : { html };
}

function tooltipHtml(layerType: string, info: PickingInfo, chunkIndex: number, store: TrackStore): string | undefined {
  switch (layerType) {
    case LayerType.Scatterplot:
      return `
        <h5>Coordinates</h5>
        <p>Longitude: ${info.coordinate?.at(0)}</p>
        <p>Latitude: ${info.coordinate?.at(1)}</p>
      `;
    case LayerType.ScreenGrid:
      return `<p>Events: ${info.object.count}</p>`;
    case LayerType.Heatmap:
      return undefined; // A heatmap cell has nothing worth showing.
    default:
      return store.tooltip(chunkIndex, info.index);
  }
}
