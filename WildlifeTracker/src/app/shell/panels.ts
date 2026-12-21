import { lucideBird, lucideMap, lucideRoute, lucideTelescope } from '@ng-icons/lucide';
import type { PanelId } from '../services/layout-state.service';

/** The icons the panels use, registered once by whoever draws them (the rail and the panel header). */
export const PANEL_ICONS = { lucideBird, lucideMap, lucideRoute, lucideTelescope };

/** What each panel is called, which icon and key stand for it, and which color it carries (see styles.css). */
export interface PanelMeta {
  label: string;
  icon: string;
  key: string;
  /** The CSS class that sets the panel's color. */
  tint: string;
}

export const PANEL_META: Readonly<Record<PanelId, PanelMeta>> = {
  studies: { label: 'Studies', icon: 'lucideTelescope', key: 'S', tint: 'tint-studies' },
  animals: { label: 'Animals', icon: 'lucideBird', key: 'A', tint: 'tint-animals' },
  display: { label: 'Track style', icon: 'lucideRoute', key: 'T', tint: 'tint-style' },
  map: { label: 'Map & theme', icon: 'lucideMap', key: 'M', tint: 'tint-map' },
};
