import type { Color } from '@deck.gl/core';
import { Animal, normalizeSex } from '../studies/animal';
import { ColorPair, colorsFor, pairOf } from './individual-colors';

/** What the tracks are colored by. The first three give each animal one color; speed and month color every segment. */
export type ColorBy = 'individual' | 'uniform' | 'sex' | 'taxon' | 'speed' | 'month';

/** The color of "One color" until the user picks another. */
export const DEFAULT_UNIFORM_COLOR: Color = [6, 182, 212, 255];

export const COLOR_BY_OPTIONS: readonly { value: ColorBy; label: string }[] = [
  { value: 'individual', label: 'Animal' },
  { value: 'uniform', label: 'One color' },
  { value: 'sex', label: 'Sex' },
  { value: 'taxon', label: 'Species' },
  { value: 'speed', label: 'Speed' },
  { value: 'month', label: 'Month' },
];

export const COLOR_BY_VALUES = COLOR_BY_OPTIONS.map(option => option.value);

/** True when each segment has its own color, so there is no single color per animal. */
export const isPerSegment = (mode: ColorBy): boolean => mode === 'speed' || mode === 'month';

type Rgb = readonly [number, number, number];

const SEX_COLORS: Readonly<Record<'female' | 'male' | 'unknown', Rgb>> = {
  female: [236, 72, 153],
  male: [59, 130, 246],
  unknown: [148, 163, 184],
};

/** For species: well separated hues that are neither of the sex colors' pink and blue, nor gray. */
const TAXON_PALETTE: readonly Rgb[] = [
  [34, 197, 94], [139, 92, 246], [6, 182, 212], [101, 163, 13], [192, 38, 211], [20, 184, 166], [168, 85, 247], [132, 204, 22],
];

/** The gray of a segment whose speed or month isn't known. */
const UNKNOWN: Rgb = [148, 163, 184];

/** Speed in km/h and its color. Between the stops the color is blended. Walking pace and flight are far apart, hence the uneven steps. */
export const SPEED_STOPS: readonly { kmh: number; color: Rgb }[] = [
  { kmh: 0, color: [99, 102, 241] },
  { kmh: 1, color: [6, 182, 212] },
  { kmh: 5, color: [34, 197, 94] },
  { kmh: 20, color: [250, 204, 21] },
  { kmh: 60, color: [239, 68, 68] },
];

export function speedColor(kmh: number): Rgb {
  if (!Number.isFinite(kmh) || kmh < 0) return UNKNOWN;
  const last = SPEED_STOPS[SPEED_STOPS.length - 1];
  if (kmh >= last.kmh) return last.color;
  const upper = SPEED_STOPS.findIndex(stop => kmh <= stop.kmh);
  const from = SPEED_STOPS[Math.max(0, upper - 1)];
  const to = SPEED_STOPS[upper];
  const t = to.kmh === from.kmh ? 0 : (kmh - from.kmh) / (to.kmh - from.kmh);
  return [0, 1, 2].map(i => Math.round(from.color[i] + (to.color[i] - from.color[i]) * t)) as unknown as Rgb;
}

export const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

/** Twelve hues around the wheel, so December sits next to January. `month` is 0 to 11. */
export function monthColor(month: number): Rgb {
  const hue = ((month * 30 + 200) % 360) / 360;
  const s = 0.7, l = 0.55;
  const a = s * Math.min(l, 1 - l);
  const channel = (n: number) => {
    const k = (n + hue * 12) % 12;
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return [channel(0), channel(8), channel(4)];
}

export function sexColor(sex: string | undefined): Rgb {
  return SEX_COLORS[normalizeSex(sex)];
}

/** What a color is found by: the animal's name. Colors the user picked win over everything but speed and month. */
export type ColorOf = (individual: string) => ColorPair;

export function makeColorResolver(
  mode: ColorBy,
  details: ReadonlyMap<string, Animal>,
  overrides: ReadonlyMap<string, Color>,
  uniform: Color = DEFAULT_UNIFORM_COLOR,
): ColorOf {
  const taxa = [...new Set([...details.values()].map(animal => animal.taxon).filter((taxon): taxon is string => !!taxon))].sort();
  const base = (individual: string): ColorPair => {
    const animal = details.get(individual);
    switch (mode) {
      case 'uniform':
        return pairOf([uniform[0], uniform[1], uniform[2]]);
      case 'sex':
        return pairOf(sexColor(animal?.sex));
      case 'taxon': {
        const index = animal?.taxon ? taxa.indexOf(animal.taxon) : -1;
        return pairOf(index < 0 ? UNKNOWN : TAXON_PALETTE[index % TAXON_PALETTE.length]);
      }
      default:
        return colorsFor(individual);
    }
  };
  return individual => {
    const picked = overrides.get(individual);
    if (picked !== undefined && !isPerSegment(mode)) return pairOf([picked[0], picked[1], picked[2]]);
    return base(individual);
  };
}

/** The legend's key for a mode that colors by animal group: which group has which color. */
export function groupKey(mode: ColorBy, details: ReadonlyMap<string, Animal>): { label: string; color: Rgb }[] {
  if (mode === 'sex') return (['female', 'male', 'unknown'] as const).map(label => ({ label, color: SEX_COLORS[label] }));
  if (mode === 'taxon') {
    const taxa = [...new Set([...details.values()].map(animal => animal.taxon).filter((taxon): taxon is string => !!taxon))].sort();
    return taxa.map((label, index) => ({ label, color: TAXON_PALETTE[index % TAXON_PALETTE.length] }));
  }
  return [];
}

/** One RGBA color per segment (and one more for the end of the last), as the layers read them. */
export function segmentColorBuffer(
  mode: 'speed' | 'month',
  sourceTimestamps: Float64Array,
  destinationTimestamps: Float64Array,
  distanceKm: Float64Array,
  segments: number,
): Uint8Array {
  const colors = new Uint8Array((segments + 1) * 4);
  for (let i = 0; i < segments; i++) {
    const start = sourceTimestamps[i * 2];
    let color: Rgb = UNKNOWN;
    if (mode === 'month') {
      if (Number.isFinite(start)) color = monthColor(new Date(start).getUTCMonth());
    } else {
      const hours = (destinationTimestamps[i * 2] - start) / 3_600_000;
      color = hours > 0 ? speedColor(distanceKm[i * 2] / hours) : UNKNOWN;
    }
    colors.set([color[0], color[1], color[2], 255], i * 4);
  }
  // The path layer reads one color per vertex, so the last vertex repeats the last segment's.
  if (segments > 0) colors.copyWithin(segments * 4, (segments - 1) * 4, segments * 4);
  return colors;
}
