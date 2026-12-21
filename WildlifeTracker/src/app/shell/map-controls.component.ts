import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCompass, lucideMinus, lucidePlus, lucideScan } from '@ng-icons/lucide';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmTooltip } from '@spartan-ng/helm/tooltip';
import { MapControlService } from '../services/map-control.service';

/** Zoom, compass and fit in one stack. Markers, terrain and labels are switches in the Map & theme panel. */
@Component({
  selector: 'app-map-controls',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgIcon, HlmButton, HlmTooltip],
  viewProviders: [provideIcons({ lucideCompass, lucideMinus, lucidePlus, lucideScan })],
  template: `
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
        <button hlmBtn variant="ghost" size="icon-sm" type="button" hlmTooltip="Fit to events (F)" position="left" aria-label="Fit to events" aria-keyshortcuts="F" (click)="map.fit()">
          <ng-icon name="lucideScan" />
        </button>
    </div>
  `,
})
export class MapControlsComponent {
  protected readonly map = inject(MapControlService);
}
