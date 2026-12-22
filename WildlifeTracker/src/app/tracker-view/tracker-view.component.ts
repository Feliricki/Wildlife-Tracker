import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, HostListener, computed, inject, signal } from '@angular/core';
import { MapPanelComponent } from '../base-maps/map-panel.component';
import { MapboxComponent } from '../base-maps/mapbox/mapbox.component';
import { DisplayPanelComponent } from '../events/display-panel.component';
import { MapControlService } from '../services/map-control.service';
import { DOCK_IDS, LayoutStateService, PanelId } from '../services/layout-state.service';
import { PlaybackService } from '../services/playback.service';
import { ShareViewService } from '../services/share-view.service';
import { StudyUrlService } from '../services/study-url.service';
import { MapStateService } from '../services/map-state.service';
import { ExplorePanelComponent } from '../study-search/explore-panel.component';
import { HintComponent } from '../shell/hint.component';
import { LegendComponent } from '../shell/legend.component';
import { PinnedCardComponent } from '../shell/pinned-card.component';
import { LoadProgressComponent } from '../shell/load-progress.component';
import { MapControlsComponent } from '../shell/map-controls.component';
import { RailComponent } from '../shell/rail.component';
import { TimelineComponent } from '../shell/timeline.component';

const SHEET_MAX = 0.9;

/**
 * The one screen of the app: the map fills it, and the rail, the panels and the map controls float on top.
 * Nothing here scrolls; each panel scrolls inside itself.
 */
@Component({
  selector: 'app-tracker-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet, HintComponent, LegendComponent, LoadProgressComponent, MapboxComponent, PinnedCardComponent, RailComponent, MapControlsComponent, ExplorePanelComponent, DisplayPanelComponent, MapPanelComponent, TimelineComponent],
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
          <div class="mb-2 flex flex-wrap items-end justify-between gap-2">
            <!-- The legend is a chip here that swipes up into a sheet. -->
            <div class="pointer-events-auto" [class.hidden]="layout.cleanView()"><app-legend /></div>
            <div class="pointer-events-auto ml-auto"><app-map-controls orientation="horizontal" /></div>
          </div>
          <div class="pointer-events-auto mb-2 flex flex-col overflow-hidden rounded-xl border bg-card shadow-xl shadow-black/25"
            [class.hidden]="layout.visiblePanels().length === 0 || layout.chromeHidden()"
            [class.transition-[height]]="!dragging()" [class.duration-200]="!dragging()"
            [style.height]="sheetHeight()">
            <!-- The handle: drag it to resize the sheet, tap it to step through its sizes, pull it down from the smallest size to close. -->
            <div role="separator" tabindex="0" aria-orientation="horizontal" aria-label="Resize the panel"
              class="flex h-5 shrink-0 cursor-grab touch-none items-center justify-center active:cursor-grabbing"
              (pointerdown)="onHandleDown($event)" (pointermove)="onHandleMove($event)" (pointerup)="onHandleUp($event)" (pointercancel)="onHandleUp($event)"
              (keydown.arrowUp)="layout.stepSheet(1); $event.preventDefault()" (keydown.arrowDown)="layout.stepSheet(-1); $event.preventDefault()">
              <span class="h-1 w-10 rounded-full bg-muted-foreground/40"></span>
            </div>
            <div class="min-h-0 flex-1">
              @for (panel of panelIds; track panel) {
                <div class="h-full" [class.hidden]="!layout.isOpen(panel)">
                  <ng-container *ngTemplateOutlet="content; context: { $implicit: panel }" />
                </div>
              }
            </div>
          </div>
          <div class="pointer-events-auto" [class.hidden]="layout.chromeHidden()"><app-rail /></div>
        </div>
        <div class="pointer-events-none absolute inset-x-3 top-3 z-10 flex flex-col items-center gap-2">
          <div class="pointer-events-auto"><app-load-progress /></div>
          <div class="pointer-events-auto"><app-pinned-card /></div>
          <div class="pointer-events-auto w-full max-w-md"><app-timeline /></div>
          @if (layout.visiblePanels().length === 0 && !layout.chromeHidden()) {
            <div class="pointer-events-auto"><app-hint /></div>
          }
        </div>
      } @else {
        <div class="pointer-events-none absolute inset-0 z-10 flex gap-2 p-2.5">
          <div class="pointer-events-auto h-full" [class.hidden]="layout.chromeHidden()"><app-rail /></div>
          <!--
            The dock: one column that always sits in the same place beside the rail. Panels stack in it in the order they were opened, and
            a panel keeps its place until it is closed. Studies takes whatever height the others leave; the rest are as tall as their content.
          -->
          <div class="pointer-events-none flex h-full w-[340px] shrink-0 flex-col gap-2" [class.hidden]="layout.visiblePanels().length === 0 || layout.chromeHidden()">
            @for (panel of panelIds; track panel) {
              <div class="pointer-events-auto min-h-0" [class.hidden]="!layout.isOpen(panel)" [style.order]="layout.slot(panel)"
                [class]="panel === 'explore' ? 'min-h-48 flex-[1_1_0]' : 'flex-[0_1_auto]'">
                <ng-container *ngTemplateOutlet="content; context: { $implicit: panel }" />
              </div>
            }
          </div>
          <div class="relative min-w-0 flex-1">
            <div class="pointer-events-auto absolute inset-x-0 bottom-9 mx-auto w-full max-w-xl"><app-timeline /></div>
          </div>
          <div class="pointer-events-none flex flex-col items-end justify-between gap-2">
            <div class="pointer-events-auto"><app-load-progress /></div>
            <div class="flex flex-col items-end gap-3 pb-[4.5rem]">
              <div class="pointer-events-auto"><app-pinned-card /></div>
              <div class="pointer-events-auto" [class.hidden]="layout.cleanView()"><app-legend /></div>
              <div class="flex items-end gap-3">
                <div class="pointer-events-auto" [class.hidden]="layout.chromeHidden()"><app-hint /></div>
                <div class="pointer-events-auto"><app-map-controls /></div>
              </div>
            </div>
          </div>
        </div>
      }

      <ng-template #content let-panel>
        @switch (panel) {
          @case ('explore') { <app-explore-panel /> }
          @case ('display') { <app-display-panel /> }
          @case ('map') { <app-map-panel /> }
        }
      </ng-template>
    </main>
  `,
})
export class TrackerViewComponent {
  protected readonly layout = inject(LayoutStateService);
  protected readonly panelIds = DOCK_IDS;

  protected readonly dragging = signal(false);
  private dragPx = signal<number | null>(null);
  private dragStartY = 0;
  private dragStartPx = 0;

  /** The sheet is the size its snap point says, or follows the finger while it is dragged. */
  protected readonly sheetHeight = computed(() => {
    const px = this.dragPx();
    return px !== null ? `${px}px` : `${this.layout.sheetFraction() * 100}dvh`;
  });

  protected onHandleDown(event: PointerEvent): void {
    const handle = event.currentTarget as HTMLElement;
    this.dragStartY = event.clientY;
    this.dragStartPx = handle.parentElement!.getBoundingClientRect().height;
    this.dragging.set(true);
    handle.setPointerCapture(event.pointerId);
  }

  protected onHandleMove(event: PointerEvent): void {
    if (!this.dragging()) return;
    const max = window.innerHeight * SHEET_MAX;
    this.dragPx.set(Math.max(0, Math.min(max, this.dragStartPx + this.dragStartY - event.clientY)));
  }

  protected onHandleUp(event: PointerEvent): void {
    if (!this.dragging()) return;
    const moved = Math.abs(event.clientY - this.dragStartY);
    const px = this.dragPx() ?? this.dragStartPx;
    this.dragging.set(false);
    this.dragPx.set(null);
    if (moved < 6) this.layout.stepSheet(1, true); // A tap.
    else this.layout.snapSheetTo(px / window.innerHeight);
  }

  private readonly studyUrl = inject(StudyUrlService);
  /** Created now so that a link's layer and colors are applied before the map first draws. */
  private readonly shareView = inject(ShareViewService);
  private readonly mapControl = inject(MapControlService);
  private readonly playback = inject(PlaybackService);

  /** One-key shortcuts: S, A, T and M toggle the panels, F frames the events and H tucks the interface away and V shows the map full screen. They stay out of the way while typing. */
  @HostListener('document:keydown', ['$event'])
  protected onKey(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;

    // Playback: Space plays and pauses, the arrows step (Shift for bigger steps), L loops. A focused button keeps its own Space.
    if (this.playback.active() && this.playback.ready()) {
      if (event.key === ' ' && !target?.closest('button, a, [role="slider"]')) {
        this.playback.toggle();
        event.preventDefault();
        return;
      }
      if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && !target?.closest('button, a, [role="slider"]')) {
        this.playback.step((event.key === 'ArrowRight' ? 1 : -1) * (event.shiftKey ? 0.1 : 0.01));
        event.preventDefault();
        return;
      }
      if (event.key === ']' || event.key === '[') {
        if (event.key === ']') this.playback.nextMovement(); else this.playback.previousMovement();
        event.preventDefault();
        return;
      }
      if (event.key.toLowerCase() === 'l') {
        this.playback.loop.update(on => !on);
        event.preventDefault();
        return;
      }
    }

    const panels: Record<string, PanelId> = { s: 'studies', a: 'animals', t: 'display', m: 'map' };
    const key = event.key.toLowerCase();
    if (key === 'f') this.mapControl.fit();
    else if (key === 'h') this.layout.toggleCleanView();
    else if (key === 'v') void this.layout.toggleFullscreen();
    else if (panels[key]) this.layout.toggle(panels[key]);
    else return;
    event.preventDefault();
  }

  constructor() {
    this.studyUrl.start();
  }
  protected readonly mapState = inject(MapStateService);
}
