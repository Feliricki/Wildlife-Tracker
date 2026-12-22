import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, HostListener, inject } from '@angular/core';
import { MapPanelComponent } from '../base-maps/map-panel.component';
import { MapboxComponent } from '../base-maps/mapbox/mapbox.component';
import { DisplayPanelComponent } from '../events/display-panel.component';
import { MapControlService } from '../services/map-control.service';
import { LayoutStateService, PANEL_IDS, PanelId } from '../services/layout-state.service';
import { StudyUrlService } from '../services/study-url.service';
import { MapStateService } from '../services/map-state.service';
import { AnimalsPanelComponent } from '../study-search/animals-panel.component';
import { HintComponent } from '../shell/hint.component';
import { LegendComponent } from '../shell/legend.component';
import { PinnedCardComponent } from '../shell/pinned-card.component';
import { LoadProgressComponent } from '../shell/load-progress.component';
import { MapControlsComponent } from '../shell/map-controls.component';
import { RailComponent } from '../shell/rail.component';
import { TimelineComponent } from '../shell/timeline.component';
import { StudiesPanelComponent } from '../study-search/studies-panel.component';

/**
 * The one screen of the app: the map fills it, and the rail, the panels and the map controls float on top.
 * Nothing here scrolls; each panel scrolls inside itself.
 */
@Component({
  selector: 'app-tracker-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet, HintComponent, LegendComponent, LoadProgressComponent, MapboxComponent, PinnedCardComponent, RailComponent, MapControlsComponent, StudiesPanelComponent, AnimalsPanelComponent, DisplayPanelComponent, MapPanelComponent, TimelineComponent],
  template: `
    <main class="fixed inset-0 overflow-hidden bg-background">
      <app-mapbox />

      <!--
        Every panel stays in the page and is only hidden when closed, so what was typed, ticked or scrolled in it
        is still there when it is opened again. Panels are laid out in a fixed order.
      -->
      @if (layout.isMobile()) {
        <div class="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex flex-col p-2 pt-0">
          <!-- The map controls ride on top of the sheet, so zoom, fit and the clean view are always at hand. -->
          <div class="pointer-events-auto mb-2 flex justify-end"><app-map-controls orientation="horizontal" /></div>
          <!-- The sheet opens and closes by growing from nothing, so the controls above it glide instead of jumping. -->
          <div class="grid transition-[grid-template-rows,opacity,visibility] duration-200 ease-out motion-reduce:transition-none"
            [class]="sheetOpen() ? 'pointer-events-auto grid-rows-[1fr] opacity-100' : 'invisible grid-rows-[0fr] opacity-0'">
            <div class="min-h-0 overflow-hidden">
              <div class="h-[50dvh] pb-2">
                @for (panel of panelIds; track panel) {
                  <div class="h-full" [class.hidden]="!layout.isOpen(panel)">
                    <ng-container *ngTemplateOutlet="content; context: { $implicit: panel }" />
                  </div>
                }
              </div>
            </div>
          </div>
          <div class="pointer-events-auto" [class.hidden]="layout.cleanView()"><app-rail /></div>
        </div>
        <div class="pointer-events-none absolute inset-x-3 top-3 z-10 flex flex-col items-center gap-2">
          <div class="pointer-events-auto"><app-load-progress /></div>
          <div class="pointer-events-auto"><app-pinned-card /></div>
          <div class="pointer-events-auto" [class.hidden]="layout.cleanView()"><app-legend /></div>
          <div class="pointer-events-auto w-full max-w-md"><app-timeline /></div>
          @if (layout.visiblePanels().length === 0 && !layout.cleanView()) {
            <div class="pointer-events-auto"><app-hint /></div>
          }
        </div>
      } @else {
        <!-- No gaps here: each panel carries its own, so a closed one leaves no trace and the others slide into place. -->
        <div class="pointer-events-none absolute inset-0 z-10 flex p-2.5">
          <div class="pointer-events-auto h-full" [class.hidden]="layout.cleanView()"><app-rail /></div>
          @for (panel of panelIds; track panel) {
            <div class="grid min-w-0 shrink-0 transition-[grid-template-columns,opacity,visibility] duration-200 ease-out motion-reduce:transition-none"
              [class]="(panelShown(panel) ? 'pointer-events-auto grid-cols-[1fr] opacity-100' : 'invisible grid-cols-[0fr] opacity-0') + (panel === 'studies' ? ' h-full' : ' max-h-full self-start')">
              <div class="min-w-0 overflow-hidden" [class.h-full]="panel === 'studies'">
                <div class="h-full w-[348px] pl-2 pr-1 pb-1">
                  <ng-container *ngTemplateOutlet="content; context: { $implicit: panel }" />
                </div>
              </div>
            </div>
          }
          <div class="relative ml-2 min-w-0 flex-1">
            <div class="pointer-events-auto absolute inset-x-0 bottom-9 mx-auto w-full max-w-xl"><app-timeline /></div>
          </div>
          <div class="pointer-events-none flex flex-col items-end justify-between gap-2">
            <div class="pointer-events-auto"><app-load-progress /></div>
            <div class="flex flex-col items-end gap-3 pb-9">
              <div class="pointer-events-auto"><app-pinned-card /></div>
              <div class="pointer-events-auto" [class.hidden]="layout.cleanView()"><app-legend /></div>
              <div class="flex items-end gap-3">
                <div class="pointer-events-auto" [class.hidden]="layout.cleanView()"><app-hint /></div>
                <div class="pointer-events-auto"><app-map-controls /></div>
              </div>
            </div>
          </div>
        </div>
      }

      <ng-template #content let-panel>
        @switch (panel) {
          @case ('studies') { <app-studies-panel /> }
          @case ('animals') { <app-animals-panel /> }
          @case ('display') { <app-display-panel /> }
          @case ('map') { <app-map-panel /> }
        }
      </ng-template>
    </main>
  `,
})
export class TrackerViewComponent {
  protected readonly layout = inject(LayoutStateService);
  protected readonly panelIds = PANEL_IDS;

  protected panelShown(panel: PanelId): boolean {
    return this.layout.isOpen(panel) && !this.layout.cleanView();
  }

  protected sheetOpen(): boolean {
    return this.layout.visiblePanels().length > 0 && !this.layout.cleanView();
  }
  private readonly studyUrl = inject(StudyUrlService);
  private readonly mapControl = inject(MapControlService);

  /** One-key shortcuts: S, A, T and M toggle the panels, F frames the events and H tucks the interface away. They stay out of the way while typing. */
  @HostListener('document:keydown', ['$event'])
  protected onKey(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;

    const panels: Record<string, PanelId> = { s: 'studies', a: 'animals', t: 'display', m: 'map' };
    const key = event.key.toLowerCase();
    if (key === 'f') this.mapControl.fit();
    else if (key === 'h') this.layout.toggleCleanView();
    else if (panels[key]) this.layout.toggle(panels[key]);
    else return;
    event.preventDefault();
  }

  constructor() {
    this.studyUrl.start();
  }
  protected readonly mapState = inject(MapStateService);
}
