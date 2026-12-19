import type { PanelId } from '../services/layout-state.service';

/** What each panel is called, which icon and key stand for it, and which color it carries (see styles.css). */
export interface PanelMeta {
  label: string;
  icon: string;
  key: string;
  /** The CSS class that sets the panel's color. */
  tint: string;
}

export const PANEL_META: Readonly<Record<PanelId, PanelMeta>> = {
  studies: { label: 'Studies', icon: 'lucideList', key: 'S', tint: 'tint-studies' },
  animals: { label: 'Animals', icon: 'lucideBird', key: 'A', tint: 'tint-animals' },
  display: { label: 'Track style', icon: 'lucideSlidersHorizontal', key: 'T', tint: 'tint-style' },
  map: { label: 'Map & theme', icon: 'lucideLayers', key: 'M', tint: 'tint-map' },
};
