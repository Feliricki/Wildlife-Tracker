import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MapPanelComponent } from '../base-maps/map-panel.component';
import { MapboxComponent } from '../base-maps/mapbox/mapbox.component';
import { DisplayPanelComponent } from '../events/display-panel.component';
import { LayoutStateService } from '../services/layout-state.service';
import { MapStateService } from '../services/map-state.service';
import { MapControlsComponent } from '../shell/map-controls.component';
import { RailComponent } from '../shell/rail.component';
import { StudiesPanelComponent } from '../study-search/studies-panel.component';

/**
 * The one screen of the app: the map fills it, and the rail, the panels and the map controls float on top.
 * Nothing here scrolls; each panel scrolls inside itself.
 */
@Component({
  selector: 'app-tracker-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MapboxComponent, RailComponent, MapControlsComponent, StudiesPanelComponent, DisplayPanelComponent, MapPanelComponent],
  template: `
    <main class="fixed inset-0 overflow-hidden bg-background">
      <app-mapbox />

      @if (layout.isMobile()) {
        <div class="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex flex-col gap-2 p-2">
          @if (layout.visiblePanels().length > 0) {
            <div class="pointer-events-auto h-[55dvh]">
              @for (panel of layout.visiblePanels(); track panel) {
                @switch (panel) {
                  @case ('studies') { <app-studies-panel /> }
                  @case ('display') { <app-display-panel /> }
                  @case ('map') { <app-map-panel /> }
                }
              }
            </div>
          }
          <div class="pointer-events-auto"><app-rail /></div>
        </div>
        <div class="pointer-events-none absolute right-2 bottom-[calc(env(safe-area-inset-bottom)+4.5rem)] z-10"
          [class.hidden]="layout.visiblePanels().length > 0">
          <div class="pointer-events-auto"><app-map-controls /></div>
        </div>
      } @else {
        <div class="pointer-events-none absolute inset-0 z-10 flex gap-2 p-2.5">
          <div class="pointer-events-auto h-full"><app-rail /></div>
          @for (panel of layout.visiblePanels(); track panel) {
            <div class="pointer-events-auto max-h-full w-[340px] shrink-0" [class]="panel === 'studies' ? 'h-full' : 'self-start'">
              @switch (panel) {
                @case ('studies') { <app-studies-panel /> }
                @case ('display') { <app-display-panel /> }
                @case ('map') { <app-map-panel /> }
              }
            </div>
          }
          <div class="flex-1"></div>
          <div class="pointer-events-auto self-end pb-9"><app-map-controls /></div>
        </div>
      }
    </main>
  `,
})
export class TrackerViewComponent {
  protected readonly layout = inject(LayoutStateService);
  protected readonly mapState = inject(MapStateService);
}
