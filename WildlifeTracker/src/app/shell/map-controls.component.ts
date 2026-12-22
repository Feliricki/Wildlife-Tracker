import { ChangeDetectionStrategy, Component, computed, ElementRef, HostListener, inject, input, signal } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCompass, lucideDownload, lucideEye, lucideEyeOff, lucideImage, lucideLink, lucideMaximize, lucideMinimize, lucideMapPin, lucideMinus, lucidePlus, lucideScan, lucideShare2, lucideSheet } from '@ng-icons/lucide';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmTooltip } from '@spartan-ng/helm/tooltip';
import { LayoutStateService } from '../services/layout-state.service';
import { MapControlService } from '../services/map-control.service';
import { MapStateService } from '../services/map-state.service';
import { ShareViewService } from '../services/share-view.service';
import { toast } from '@spartan-ng/brain/sonner';
import { toCsv, toGeoJson, exportFileName } from '../studies/track-export';

/** Zoom, compass and fit in one stack; the study markers and the tidy-up switch in another. Terrain and labels live in Map & theme. */
@Component({
  selector: 'app-map-controls',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgIcon, HlmButton, HlmTooltip],
  viewProviders: [provideIcons({ lucideCompass, lucideDownload, lucideEye, lucideEyeOff, lucideImage, lucideLink, lucideMaximize, lucideMinimize, lucideMapPin, lucideMinus, lucidePlus, lucideScan, lucideShare2, lucideSheet })],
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
      <button hlmBtn variant="ghost" size="icon-sm" type="button" [hlmTooltip]="layout.fullscreen() ? 'Leave full screen (V)' : 'Full screen map (V)'"
        [position]="tip()" [attr.aria-label]="layout.fullscreen() ? 'Leave full screen' : 'Full screen map'" aria-keyshortcuts="V"
        [attr.aria-pressed]="layout.fullscreen()" (click)="layout.toggleFullscreen()">
        <ng-icon [name]="layout.fullscreen() ? 'lucideMinimize' : 'lucideMaximize'" />
      </button>
      <div class="relative">
        <button hlmBtn variant="ghost" size="icon-sm" type="button" hlmTooltip="Share and export" [position]="tip()" aria-label="Share and export"
          aria-haspopup="menu" [attr.aria-expanded]="menuOpen()" [attr.aria-pressed]="menuOpen()" (click)="menuOpen.set(!menuOpen())">
          <ng-icon name="lucideShare2" />
        </button>
        @if (menuOpen()) {
          <div role="menu" aria-label="Share and export"
            class="absolute z-50 w-56 rounded-xl border bg-card p-1 text-sm shadow-xl shadow-black/25"
            [class]="row() ? 'bottom-full right-0 mb-2' : 'right-full bottom-0 mr-2'">
            <button role="menuitem" type="button" class="wt-menu-item" (click)="copyLink()"><ng-icon name="lucideLink" /> Copy link to this view</button>
            <button role="menuitem" type="button" class="wt-menu-item" (click)="download('geojson')"><ng-icon name="lucideDownload" /> Download GeoJSON</button>
            <button role="menuitem" type="button" class="wt-menu-item" (click)="download('csv')"><ng-icon name="lucideSheet" /> Download CSV</button>
            <button role="menuitem" type="button" class="wt-menu-item" (click)="saveImage()"><ng-icon name="lucideImage" /> Save map image</button>
            <p class="px-2 pb-1 pt-1.5 text-[11px] leading-snug text-muted-foreground">Downloads hold the animals and time window you are looking at.</p>
          </div>
        }
      </div>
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
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly share = inject(ShareViewService);
  protected readonly menuOpen = signal(false);

  @HostListener('document:pointerdown', ['$event'])
  protected outside(event: Event): void {
    if (this.menuOpen() && !this.host.nativeElement.contains(event.target as Node)) this.menuOpen.set(false);
  }

  @HostListener('keydown.escape')
  protected escape(): void {
    this.menuOpen.set(false);
  }

  protected async copyLink(): Promise<void> {
    this.menuOpen.set(false);
    await this.share.copyLink();
  }

  protected download(kind: 'geojson' | 'csv'): void {
    this.menuOpen.set(false);
    const events = this.map.exportEvents();
    if (events.length === 0) {
      toast.info('There are no events on the map to download.');
      return;
    }
    const name = exportFileName(this.state.currentStudy()?.name, kind);
    const blob = kind === 'csv'
      ? new Blob([toCsv(events)], { type: 'text/csv;charset=utf-8' })
      : new Blob([JSON.stringify(toGeoJson(events))], { type: 'application/geo+json' });
    save(blob, name);
    toast.success(`Saved ${events.length.toLocaleString()} events to ${name}.`);
  }

  protected async saveImage(): Promise<void> {
    this.menuOpen.set(false);
    const blob = await this.map.snapshot();
    if (blob === null) {
      toast.error('The map image could not be made in this browser.');
      return;
    }
    save(blob, exportFileName(this.state.currentStudy()?.name, 'png'));
  }

  protected readonly tip = computed(() => (this.row() ? 'top' : 'left'));
}

/** Hands a blob to the browser as a download. */
function save(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
