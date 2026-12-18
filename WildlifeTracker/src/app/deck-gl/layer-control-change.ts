import type { Color } from '@deck.gl/core';
import type { LayerCategory } from './layer-type';

/** A color, or a list of colors (the color range of the aggregation layers). */
export type ControlValue = number | string | boolean | Color | Color[];

/** A single edit made in the visualization panel; `field` is the name of a deck.gl layer prop. */
export interface ControlChange {
  category: LayerCategory;
  field: string;
  value: ControlValue;
}

/** Edits the user has made, per category. New layers are created with these applied. */
export type LayerOverrides = Record<LayerCategory, Record<string, ControlValue>>;
