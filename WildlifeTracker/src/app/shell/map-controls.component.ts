import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCompass, lucideEye, lucideEyeOff, lucideMapPin, lucideMinus, lucidePlus, lucideScan } from '@ng-icons/lucide';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmTooltip } from '@spartan-ng/helm/tooltip';
import { LayoutStateService } from '../services/layout-state.service';
import { MapControlService } from '../services/map-control.service';
import { MapStateService } from '../services/map-state.service';

/** Zoom, compass and fit in one stack; the study markers and the tidy-up switch in another. Terrain and labels live in Map & theme. */
@Component({
  selector: 'app-map-controls',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgIcon, HlmButton, HlmTooltip],
  viewProviders: [provideIcons({ lucideCompass, lucideEye, lucideEyeOff, lucideMapPin, lucideMinus, lucidePlus, lucideScan })],
  template: `
    <div class="flex items-end gap-2" [class.flex-col]="!row()">
    <div class="flex rounded-xl border bg-card p-0.5 shadow-xl shadow-black/25" [class.flex-col]="!row()">
        <button hlmBtn variant="ghost" size="icon-sm" type="button" hlmTooltip="Zoom in" [position]="tip()" aria-label="Zoom in" (click)="map.zoomIn()">
          <ng-icon name="lucidePlus" />
        </button>
        <button hlmBtn variant="ghost" size="icon-sm" type="button" hlmTooltip="Zoom out" [position]="tip()" aria-label="Zoom out" (click)="map.zoomOut()">
          <ng-icon name="lucideMinus" />
        </button>
        <button hlmBtn variant="ghost" size="icon-sm" type="button" hlmTooltip="Reset north and tilt" [position]="tip()"
          aria-label="Reset north and tilt" (click)="map.resetNorth()">
          <ng-icon name="lucideCompass" [style.transform]="'rotate(' + -map.bearing() + 'deg)'" />
        </button>
        <button hlmBtn variant="ghost" size="icon-sm" type="button" hlmTooltip="Fit to events (F)" [position]="tip()" aria-label="Fit to events" aria-keyshortcuts="F" (click)="map.fit()">
          <ng-icon name="lucideScan" />
        </button>
    </div>

    <div class="flex rounded-xl border bg-card p-0.5 shadow-xl shadow-black/25" [class.flex-col]="!row()">
      <button hlmBtn variant="ghost" size="icon-sm" type="button" [hlmTooltip]="state.pointsVisible() ? 'Hide study markers' : 'Show study markers'"
        [position]="tip()" [attr.aria-label]="state.pointsVisible() ? 'Hide study markers' : 'Show study markers'"
        [attr.aria-pressed]="state.pointsVisible()" class="tint-studies" [class.wt-tint]="state.pointsVisible()" (click)="state.togglePointsVisibility()">
        <ng-icon name="lucideMapPin" />
      </button>
      <button hlmBtn variant="ghost" size="icon-sm" type="button" [hlmTooltip]="layout.cleanView() ? 'Show panels and legend (H)' : 'Hide panels and legend (H)'"
        [position]="tip()" [attr.aria-label]="layout.cleanView() ? 'Show panels and legend' : 'Hide panels and legend'" aria-keyshortcuts="H"
        [attr.aria-pressed]="layout.cleanView()" (click)="layout.toggleCleanView()">
        <ng-icon [name]="layout.cleanView() ? 'lucideEye' : 'lucideEyeOff'" />
      </button>
    </div>
    </div>
  `,
})
export class MapControlsComponent {
  protected readonly map = inject(MapControlService);
  protected readonly state = inject(MapStateService);
  protected readonly layout = inject(LayoutStateService);
  /** A column on the desktop; a single row where the screen is narrow and sits above a sheet. */
  readonly orientation = input<'vertical' | 'horizontal'>('vertical');
  protected readonly row = computed(() => this.orientation() === 'horizontal');
  protected readonly tip = computed(() => (this.row() ? 'top' : 'left'));
}
