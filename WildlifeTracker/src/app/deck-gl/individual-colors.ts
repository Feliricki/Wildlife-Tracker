import type { Color } from '@deck.gl/core';

export type ColorPair = [source: Color, target: Color];

/**
 * Cool, well separated hues, mid-saturated so they read on both the dark and the light basemap. The warm colors (amber, orange)
 * are left to the study markers and the heatmaps, so a track is never mistaken for either.
 */
const PALETTE: readonly [number, number, number][] = [
  [6, 182, 212], // cyan
  [139, 92, 246], // violet
  [34, 197, 94], // green
  [236, 72, 153], // pink
  [59, 130, 246], // blue
  [20, 184, 166], // teal
  [192, 38, 211], // magenta
  [101, 163, 13], // lime
];

const colorsByIndividual = new Map<string, ColorPair>();

/** Arcs fade from the first color to a lighter shade of it. */
export function lighten([r, g, b]: readonly [number, number, number], amount: number): Color {
  const mix = (channel: number) => Math.round(channel + (255 - channel) * amount);
  return [mix(r), mix(g), mix(b), 255];
}

/** Every animal keeps the same colors for as long as its data stays loaded. The palette repeats after eight animals. */
export function colorsFor(individual: string): ColorPair {
  let colors = colorsByIndividual.get(individual);
  if (colors === undefined) {
    const base = PALETTE[colorsByIndividual.size % PALETTE.length];
    colors = pairOf(base);
    colorsByIndividual.set(individual, colors);
  }
  return colors;
}

/** The two colors of an arc that starts as the given color. */
export function pairOf(base: readonly [number, number, number]): ColorPair {
  return [[...base, 255], lighten(base, 0.35)];
}

export function clearIndividualColors(): void {
  colorsByIndividual.clear();
}
