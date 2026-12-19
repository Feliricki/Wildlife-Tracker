import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCompass, lucideMapPin, lucideMinus, lucideMountain, lucidePlus, lucideScan, lucideTag } from '@ng-icons/lucide';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmTooltip } from '@spartan-ng/helm/tooltip';
import { MapControlService } from '../services/map-control.service';
import { MapStateService } from '../services/map-state.service';
import { MapStyleService } from '../services/map-style.service';

/** Zoom, compass and fit in one stack, and the study marker, terrain and label switches in another. */
@Component({
  selector: 'app-map-controls',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgIcon, HlmButton, HlmTooltip],
  viewProviders: [provideIcons({ lucideCompass, lucideMapPin, lucideMinus, lucideMountain, lucidePlus, lucideScan, lucideTag })],
  template: `
    <div class="flex flex-col items-end gap-2">
      <div class="flex flex-col rounded-xl border bg-card p-0.5 shadow-xl shadow-black/25">
        <button hlmBtn variant="ghost" size="icon-sm" type="button" hlmTooltip="Zoom in" position="left" aria-label="Zoom in" (click)="map.zoomIn()">
          <ng-icon name="lucidePlus" />
        </button>
        <button hlmBtn variant="ghost" size="icon-sm" type="button" hlmTooltip="Zoom out" position="left" aria-label="Zoom out" (click)="map.zoomOut()">
          <ng-icon name="lucideMinus" />
        </button>
        <button hlmBtn variant="ghost" size="icon-sm" type="button" hlmTooltip="Reset north and tilt" position="left"
          aria-label="Reset north and tilt" (click)="map.resetNorth()">
          <ng-icon name="lucideCompass" [style.transform]="'rotate(' + -map.bearing() + 'deg)'" />
        </button>
      </div>

      <div class="flex flex-col rounded-xl border bg-card p-0.5 shadow-xl shadow-black/25">
        <button hlmBtn variant="ghost" size="icon-sm" type="button" hlmTooltip="Fit to events (F)" position="left" aria-label="Fit to events" aria-keyshortcuts="F" (click)="map.fit()">
          <ng-icon name="lucideScan" />
        </button>
        <button hlmBtn variant="ghost" size="icon-sm" type="button" hlmTooltip="Study markers" position="left" aria-label="Study markers"
          [attr.aria-pressed]="state.pointsVisible()" [class.text-highlight]="state.pointsVisible()" [class.bg-accent]="state.pointsVisible()"
          (click)="state.togglePointsVisibility()">
          <ng-icon name="lucideMapPin" />
        </button>
        <button hlmBtn variant="ghost" size="icon-sm" type="button" hlmTooltip="Terrain" position="left" aria-label="Terrain"
          [attr.aria-pressed]="style.terrain()" [class.text-highlight]="style.terrain()" [class.bg-accent]="style.terrain()"
          (click)="style.setTerrain(!style.terrain())">
          <ng-icon name="lucideMountain" />
        </button>
        <button hlmBtn variant="ghost" size="icon-sm" type="button" hlmTooltip="Labels" position="left" aria-label="Labels"
          [attr.aria-pressed]="style.labels()" [class.text-highlight]="style.labels()" [class.bg-accent]="style.labels()"
          (click)="style.setLabels(!style.labels())">
          <ng-icon name="lucideTag" />
        </button>
      </div>
    </div>
  `,
})
export class MapControlsComponent {
  protected readonly map = inject(MapControlService);
  protected readonly style = inject(MapStyleService);
  protected readonly state = inject(MapStateService);
}
