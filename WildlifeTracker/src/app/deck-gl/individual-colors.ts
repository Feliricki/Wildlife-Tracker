import type { Color } from '@deck.gl/core';

type ColorPair = [source: Color, target: Color];

const colorsByIndividual = new Map<string, ColorPair>();

function randomColor(): Color {
  return [randomByte(), randomByte(), randomByte(), 255];
}

function randomByte(): number {
  return Math.round(Math.random() * 255);
}

/** Every animal keeps the same colors for as long as its data stays loaded. */
export function colorsFor(individual: string): ColorPair {
  let colors = colorsByIndividual.get(individual);
  if (colors === undefined) {
    colors = [randomColor(), randomColor()];
    colorsByIndividual.set(individual, colors);
  }
  return colors;
}

export function clearIndividualColors(): void {
  colorsByIndividual.clear();
}
