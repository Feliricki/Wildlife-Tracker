import { ScatterplotLayer, TextLayer } from '@deck.gl/layers';
import type { Layer } from '@deck.gl/core';
import type { ColorOf } from './color-by';
import type { TimeWindow } from './time-filter';
import type { EventPoint } from './track-types';

export type MarkerKind = 'start' | 'end' | 'death' | 'birth' | 'tagged';

/** A place worth marking on an animal's track. */
export interface Marker {
  individual: string;
  kind: MarkerKind;
  position: [longitude: number, latitude: number];
  timestamp: number;
  /** How the animal died, when Movebank says. */
  detail?: string;
}

export interface Mortality {
  ms: number;
  type?: string;
  /** Where it died, when the study says; otherwise the last fix before the date stands in. */
  place?: [longitude: number, latitude: number];
}

/** Where an animal was born or hatched, and where it was tagged, when Movebank says. */
export interface Origin {
  birth?: [longitude: number, latitude: number];
  tagged?: [longitude: number, latitude: number];
}

export const MARKER_IDS = { start: 'marker-start', end: 'marker-end', death: 'marker-death', birth: 'marker-birth', tagged: 'marker-tagged' } as const;

interface Ends {
  first: EventPoint;
  last: EventPoint;
  /** The last event on or before the death. */
  beforeDeath?: EventPoint;
}

/**
 * The first and last event of every animal that is shown (inside the window), and where each one that died was last seen.
 * Movebank gives the date of a death and, in some studies, the place; without it the place is the last fix on or before that date.
 * A death replaces the end marker unless the tag went on reporting afterwards.
 */
export function computeMarkers(
  points: readonly EventPoint[],
  hidden: ReadonlySet<string>,
  window: TimeWindow | null,
  mortality: ReadonlyMap<string, Mortality>,
  origins: ReadonlyMap<string, Origin> = new Map(),
): Marker[] {
  const ends = new Map<string, Ends>();
  for (const point of points) {
    if (hidden.has(point.individual)) continue;
    const time = point.timestamp;
    if (window !== null && (time < window[0] || time > window[1])) continue;

    const own = ends.get(point.individual);
    if (own === undefined) {
      ends.set(point.individual, { first: point, last: point, beforeDeath: undefined });
    } else {
      if (time < own.first.timestamp) own.first = point;
      if (time > own.last.timestamp) own.last = point;
    }
    const death = mortality.get(point.individual);
    const entry = ends.get(point.individual)!;
    if (death !== undefined && time <= death.ms && (entry.beforeDeath === undefined || time > entry.beforeDeath.timestamp)) {
      entry.beforeDeath = point;
    }
  }

  const markers: Marker[] = [];
  for (const [individual, { first, last, beforeDeath }] of ends) {
    const death = mortality.get(individual);
    const died = death !== undefined && (beforeDeath !== undefined || death.place !== undefined) && (window === null || (death.ms >= window[0] && death.ms <= window[1]));
    if (first !== last) markers.push({ individual, kind: 'start', position: first.location, timestamp: first.timestamp });
    if (died) markers.push({ individual, kind: 'death', position: death.place ?? beforeDeath!.location, timestamp: death.ms, detail: death.type });
    if (!died || last.timestamp > death.ms) markers.push({ individual, kind: 'end', position: last.location, timestamp: last.timestamp });

    // Places that don't belong to a moment of the track: they stay whatever the window says, and appear from the start of playback.
    const origin = origins.get(individual);
    if (origin?.birth) markers.push({ individual, kind: 'birth', position: origin.birth, timestamp: -Infinity });
    if (origin?.tagged) markers.push({ individual, kind: 'tagged', position: origin.tagged, timestamp: -Infinity });
  }
  return markers;
}

/** First: a ring in the animal's color. Last: a filled dot with a white edge. Death: a white cross. */
export function createMarkerLayers(markers: readonly Marker[], colorOf: ColorOf): Layer[] {
  if (markers.length === 0) return [];
  const of = (kind: MarkerKind) => markers.filter(marker => marker.kind === kind);
  const color = (marker: Marker) => colorOf(marker.individual)[0];
  const layers: Layer[] = [];

  layers.push(new ScatterplotLayer<Marker>({
    id: MARKER_IDS.start,
    data: of('start'),
    pickable: true,
    filled: false,
    stroked: true,
    radiusUnits: 'pixels',
    lineWidthUnits: 'pixels',
    getPosition: marker => marker.position,
    getRadius: 6,
    getLineWidth: 2.5,
    getLineColor: marker => {
      const [r, g, b] = color(marker);
      return [r, g, b, 255];
    },
  }));
  layers.push(new ScatterplotLayer<Marker>({
    id: MARKER_IDS.end,
    data: of('end'),
    pickable: true,
    stroked: true,
    radiusUnits: 'pixels',
    lineWidthUnits: 'pixels',
    getPosition: marker => marker.position,
    getRadius: 5,
    getLineWidth: 1.5,
    getFillColor: marker => {
      const [r, g, b] = color(marker);
      return [r, g, b, 255];
    },
    getLineColor: [255, 255, 255, 240],
  }));
  const glyph = (id: string, kind: MarkerKind, text: string, size: number) => new TextLayer<Marker>({
    id,
    data: of(kind),
    pickable: true,
    getPosition: marker => marker.position,
    getText: () => text,
    getSize: size,
    sizeUnits: 'pixels',
    getColor: [255, 255, 255, 255],
    fontWeight: 700,
    outlineWidth: 4,
    outlineColor: [0, 0, 0, 220],
    fontSettings: { sdf: true },
    characterSet: [text],
    getTextAnchor: 'middle',
    getAlignmentBaseline: 'center',
  });
  // A cross where it died, a star where it was born, a diamond where it was tagged: shapes, so they don't rely on color.
  layers.push(glyph(MARKER_IDS.death, 'death', '✕', 20));
  layers.push(glyph(MARKER_IDS.birth, 'birth', '★', 18));
  layers.push(glyph(MARKER_IDS.tagged, 'tagged', '◆', 14));
  return layers;
}
