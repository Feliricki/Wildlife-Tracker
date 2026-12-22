import type { Color } from '@deck.gl/core';
import { ControlValue } from '../deck-gl/layer-control-change';
import { LayerCategory, LayerType } from '../deck-gl/layer-type';
import { CONTOUR_PRESETS, CONTOUR_PRESETS_SAFE } from '../deck-gl/layer-defaults';

/**
 * What the visualization panel offers for each kind of layer.
 * `field` is the name of the deck.gl layer prop the control sets. A control with `layers` only shows for those layers.
 */
interface ControlBase {
  field: string;
  label: string;
  layers?: readonly LayerType[];
}

export interface SliderControl extends ControlBase {
  kind: 'slider';
  min: number;
  max: number;
  step?: number;
  /** Shown after the value, e.g. "px". */
  unit?: string;
  /** For values between 0 and 1: shown as a percentage. */
  percent?: boolean;
}

export interface SelectControl extends ControlBase {
  kind: 'select';
  options: readonly { label: string; value: ControlValue; layers?: readonly LayerType[] }[];
}

export interface ColorControl extends ControlBase {
  kind: 'color';
}

/** An on/off switch. */
export interface SwitchControl extends ControlBase {
  kind: 'switch';
  /** Shown until the user flips it. Off when missing. */
  defaultValue?: boolean;
}

/** A free text field. */
export interface TextControl extends ControlBase {
  kind: 'text';
  placeholder?: string;
}

/** A number box, for values that don't suit a slider. */
export interface NumberControl extends ControlBase {
  kind: 'number';
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
}

export type Control = SliderControl | SelectControl | ColorControl | SwitchControl | TextControl | NumberControl;

export const isSlider = (control: Control): control is SliderControl => control.kind === 'slider';
export const isSelect = (control: Control): control is SelectControl => control.kind === 'select';
export const isSwitch = (control: Control): control is SwitchControl => control.kind === 'switch';
export const isText = (control: Control): control is TextControl => control.kind === 'text';
export const isNumber = (control: Control): control is NumberControl => control.kind === 'number';
export const isColor = (control: Control): control is ColorControl => control.kind === 'color';

/** Colors offered for the aggregation layers. */
const COLOR_RANGE_THEMES: { label: string; colors: Color[] }[] = [
  { label: 'Theme 1', colors: [[255, 255, 178], [254, 217, 118], [254, 178, 76], [253, 141, 60], [240, 59, 32], [189, 0, 38]] },
  { label: 'Theme 2', colors: [[1, 152, 189], [73, 227, 206], [216, 254, 181], [254, 237, 177], [254, 173, 84], [209, 55, 78]] },
  { label: 'Theme 3', colors: [[0, 25, 0, 25], [0, 85, 0, 85], [0, 127, 0, 127], [0, 170, 0, 170], [0, 190, 0, 190], [0, 255, 0, 255]] },
];

// The same three characters as above (warm, cool to warm, one hue), then a general-purpose one, each in colors that
// stay apart with every common kind of color blindness: they differ in lightness as well as hue, and avoid red against green.
COLOR_RANGE_THEMES.push(
  { label: 'Theme 1, color-blind safe (magma)', colors: [[84, 24, 124], [150, 44, 129], [213, 66, 112], [250, 120, 93], [254, 187, 129], [252, 245, 191]] },
  { label: 'Theme 2, color-blind safe (blue to orange)', colors: [[69, 117, 180], [145, 191, 219], [224, 243, 248], [254, 224, 144], [252, 141, 89], [215, 48, 39]] },
  { label: 'Theme 3, color-blind safe (blues)', colors: [[198, 219, 239], [158, 202, 225], [107, 174, 214], [66, 146, 198], [33, 113, 181], [8, 69, 148]] },
  // Viridis: dark purple to yellow. It also holds up in greyscale.
  { label: 'Color-blind safe (viridis)', colors: [[68, 1, 84], [59, 82, 139], [33, 145, 140], [94, 201, 98], [189, 223, 38], [253, 231, 37]] },
);

const UNITS = [
  { label: 'Meters', value: 'meters' },
  { label: 'Pixels', value: 'pixels' },
];

/**
 * The Color control of the track and dot layers. It isn't a layer prop: it sets the color of "One color" in the legend's
 * Color by, and choosing a color switches to that mode.
 */
export const UNIFORM_COLOR = 'uniformColor';

export const CONTROLS: Readonly<Record<LayerCategory, readonly Control[]>> = {
  path: [
    { kind: 'color', field: UNIFORM_COLOR, label: 'Color' },
    { kind: 'select', field: 'widthUnits', label: 'Units', options: UNITS },
    { kind: 'switch', field: 'toggleTooltip', label: 'Tooltip', defaultValue: true },
    { kind: 'slider', field: 'widthScale', label: 'Width', min: 0, max: 20 },
    { kind: 'slider', field: 'widthMinPixels', label: 'Min Width', min: 0, max: 20, unit: 'px' },
    { kind: 'slider', field: 'opacity', label: 'Opacity', min: 0, max: 1, step: 0.01, percent: true },
  ],
  point: [
    { kind: 'color', field: UNIFORM_COLOR, label: 'Color' },
    { kind: 'select', field: 'radiusUnits', label: 'Units', options: UNITS },
    { kind: 'slider', field: 'getRadius', label: 'Radius', min: 0, max: 1000 },
    { kind: 'slider', field: 'radiusMinPixels', label: 'Min Radius', min: 0, max: 20, unit: 'px' },
    { kind: 'slider', field: 'opacity', label: 'Opacity', min: 0, max: 1, step: 0.01, percent: true },
  ],
  aggregation: [
    {
      kind: 'select', field: 'aggregation', label: 'Aggregation',
      options: [
        { label: 'Sum', value: 'SUM' },
        { label: 'Mean', value: 'MEAN' },
        { label: 'Min', value: 'MIN', layers: [LayerType.ScreenGrid] },
        { label: 'Max', value: 'MAX', layers: [LayerType.ScreenGrid] },
      ],
      layers: [LayerType.Heatmap, LayerType.Contour, LayerType.ScreenGrid],
    },
    {
      kind: 'select', field: 'colorRange', label: 'Theme',
      options: COLOR_RANGE_THEMES.map(theme => ({ label: theme.label, value: theme.colors })),
      layers: [LayerType.Heatmap, LayerType.ScreenGrid, LayerType.Hexagon],
    },
    { kind: 'slider', field: 'radius', label: 'Hexagon size', min: 500, max: 200000, step: 500, unit: ' m', layers: [LayerType.Hexagon] },
    { kind: 'slider', field: 'elevationScale', label: 'Height', min: 0.1, max: 5, step: 0.1, layers: [LayerType.Hexagon] },
    { kind: 'slider', field: 'coverage', label: 'Coverage', min: 0.1, max: 1, step: 0.05, percent: true, layers: [LayerType.Hexagon] },
    { kind: 'switch', field: 'extruded', label: '3D columns', defaultValue: true, layers: [LayerType.Hexagon] },
    {
      kind: 'select', field: 'contours', label: 'Lines',
      options: [
        { label: 'A few', value: CONTOUR_PRESETS.sparse },
        { label: 'Some', value: CONTOUR_PRESETS.medium },
        { label: 'Many', value: CONTOUR_PRESETS.dense },
        { label: 'A few, color-blind safe', value: CONTOUR_PRESETS_SAFE.sparse },
        { label: 'Some, color-blind safe', value: CONTOUR_PRESETS_SAFE.medium },
        { label: 'Many, color-blind safe', value: CONTOUR_PRESETS_SAFE.dense },
      ],
      layers: [LayerType.Contour],
    },
    { kind: 'slider', field: 'cellSize', label: 'Cell Size', min: 500, max: 50000, step: 500, unit: ' m', layers: [LayerType.Contour] },
    { kind: 'slider', field: 'radiusPixels', label: 'Radius', min: 10, max: 200, unit: 'px', layers: [LayerType.Heatmap] },
    { kind: 'slider', field: 'intensity', label: 'Intensity', min: 0.1, max: 10, step: 0.1, layers: [LayerType.Heatmap] },
    { kind: 'slider', field: 'threshold', label: 'Threshold', min: 0, max: 0.5, step: 0.01, layers: [LayerType.Heatmap] },
    { kind: 'slider', field: 'cellSizePixels', label: 'Cell Size', min: 20, max: 200, step: 10, unit: 'px', layers: [LayerType.ScreenGrid] },
  ],
};
