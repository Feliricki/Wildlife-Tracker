import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { HlmSwitch } from '@spartan-ng/helm/switch';
import { LayoutStateService } from '../services/layout-state.service';
import { MapStateService } from '../services/map-state.service';
import { BASEMAPS, MapStyleService } from '../services/map-style.service';
import { ThemePreference, ThemeService } from '../services/theme.service';
import { PanelComponent } from '../shell/panel.component';
import { SegmentedComponent, SegmentedOption } from '../shell/segmented.component';

const THEME_OPTIONS: readonly SegmentedOption<ThemePreference>[] = [
  { value: 'dark', label: 'Dark' },
  { value: 'light', label: 'Light' },
  { value: 'system', label: 'System' },
];

/** The basemap and what is drawn on it, and the colour theme. Called Map & theme in the interface. */
@Component({
  selector: 'app-map-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PanelComponent, SegmentedComponent, HlmSwitch],
  template: `
    <app-panel title="Map &amp; theme" panel="map" (closed)="layout.close('map')">
      <div class="flex flex-col gap-4 pt-1">
        <section>
          <h3 class="wt-field-label">Basemap</h3>
          <div class="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Basemap">
            @for (basemap of basemaps; track basemap.id) {
              <button type="button" role="radio" [attr.aria-checked]="style.basemap() === basemap.id"
                class="overflow-hidden rounded-lg border text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                [class.ring-2]="style.basemap() === basemap.id" [class.ring-highlight]="style.basemap() === basemap.id"
                (click)="style.selectBasemap(basemap.id)">
                <span class="block h-10" [style.background]="basemap.swatch"></span>
                <span class="block px-2 py-1 text-xs">{{ basemap.label }}</span>
              </button>
            }
          </div>
        </section>

        <section class="flex flex-col gap-3">
          <div class="flex items-center justify-between">
            <label class="text-[13px]" for="labels">Labels</label>
            <hlm-switch inputId="labels" [checked]="style.labels()" (checkedChange)="style.setLabels($event)" />
          </div>
          <div class="flex items-center justify-between">
            <label class="text-[13px]" for="terrain">Terrain</label>
            <hlm-switch inputId="terrain" [checked]="style.terrain()" (checkedChange)="style.setTerrain($event)" />
          </div>
          <div class="flex items-center justify-between">
            <label class="text-[13px]" for="markers">Study markers</label>
            <hlm-switch inputId="markers" [checked]="mapState.pointsVisible()" (checkedChange)="mapState.togglePointsVisibility()" />
          </div>
          <div class="flex items-center justify-between" title="A ring where each animal's track starts, a dot where it ends, a cross where it died, a star where it was born and a diamond where it was tagged (when Movebank says).">
            <label class="text-[13px]" for="end-markers">Start, end, death and origin</label>
            <hlm-switch inputId="end-markers" [checked]="mapState.endMarkers()" (checkedChange)="mapState.setEndMarkers($event)" />
          </div>
        </section>

        <section>
          <h3 class="wt-field-label">Theme</h3>
          <app-segmented label="Theme" [options]="themeOptions" [value]="theme.preference()" (valueChange)="theme.set($event)" />
        </section>
      </div>
    </app-panel>
  `,
  host: { class: 'block h-full min-h-0' },
})
export class MapPanelComponent {
  protected readonly layout = inject(LayoutStateService);
  protected readonly style = inject(MapStyleService);
  protected readonly mapState = inject(MapStateService);
  protected readonly theme = inject(ThemeService);

  protected readonly basemaps = BASEMAPS;
  protected readonly themeOptions = THEME_OPTIONS;
}
