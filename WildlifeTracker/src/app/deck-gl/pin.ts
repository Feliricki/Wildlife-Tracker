import type { PickingInfo } from '@deck.gl/core';
import { LayerType } from './layer-type';
import { parseLayerId } from './layer-factory';
import type { SegmentInfo, TrackStore, TrailInfo } from './track-store';

/** What a click pinned: one segment of an animal's track, or (for path layers) a whole stretch of it. */
export type Pinned =
  | { kind: 'segment'; segment: SegmentInfo }
  | { kind: 'trail'; trail: TrailInfo };

/** The pin for whatever was clicked, or null when it was nothing that has numbers to show. */
export function pinFor(info: PickingInfo, store: TrackStore): Pinned | null {
  if (!info.layer || info.index === -1) return null;
  const { type, index: chunkIndex } = parseLayerId(info.layer.id);
  switch (type) {
    case LayerType.Path:
    case LayerType.Trips: {
      const trail = store.trail(chunkIndex);
      return trail === undefined ? null : { kind: 'trail', trail };
    }
    case LayerType.Arc:
    case LayerType.Line: {
      const segment = store.segment(chunkIndex, info.index);
      return segment === undefined ? null : { kind: 'segment', segment };
    }
    default:
      return null;
  }
}
