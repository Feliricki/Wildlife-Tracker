import type { Color } from '@deck.gl/core';

/** Converts a `#rrggbb` string from a color picker to an opaque RGBA color. */
export function hexToRgba(hex: string): Color {
  const channel = (start: number) => Math.min(255, Math.max(0, parseInt(hex.slice(start, start + 2), 16)));
  return [channel(1), channel(3), channel(5), 255];
}
