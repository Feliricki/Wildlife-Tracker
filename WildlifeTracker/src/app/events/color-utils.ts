import type { Color } from '@deck.gl/core';

/** Converts a `#rrggbb` string from a color picker to an opaque RGBA color. */
export function hexToRgba(hex: string): Color {
  const channel = (start: number) => Math.min(255, Math.max(0, parseInt(hex.slice(start, start + 2), 16)));
  return [channel(1), channel(3), channel(5), 255];
}

/** Converts a color to the `#rrggbb` string a color picker wants. Anything unusable is black. */
export function rgbaToHex(color: unknown): string {
  if (!Array.isArray(color) || color.length < 3) return '#000000';
  const channel = (value: unknown) =>
    Math.min(255, Math.max(0, Math.round(Number(value) || 0))).toString(16).padStart(2, '0');
  return `#${channel(color[0])}${channel(color[1])}${channel(color[2])}`;
}
