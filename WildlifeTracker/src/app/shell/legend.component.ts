import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { AnimalSummaryComponent } from './animal-summary.component';
import { lucideChevronDown, lucideChevronRight, lucideChevronUp, lucideCrosshair, lucideEye, lucideEyeOff, lucideRotateCcw, lucideSearch, lucideVideo } from '@ng-icons/lucide';
import {
  ALTITUDE_STOPS, COLOR_BY_OPTIONS, ColorBy, MEASURE_OF, MONTH_NAMES, SPEED_STOPS, groupKey, isPerSegment, makeColorResolver, categoryOfMode, monthColor, hourColor, sexColor,
} from '../deck-gl/color-by';
import { categoriesAvailable } from '../deck-gl/animal-categories';
import { everyoneHidden } from '../deck-gl/individual-visibility';
import { LayerType } from '../deck-gl/layer-type';
import { LayoutStateService } from '../services/layout-state.service';
import { MapControlService } from '../services/map-control.service';
import { MapStateService } from '../services/map-state.service';
import { PlaybackService } from '../services/playback.service';
import { OverlayStateService } from '../services/overlay-state.service';
import { readStored, writeStored } from '../services/persistence';
import { Animal, normalizeSex } from '../studies/animal';
import { hexToRgba, rgbaToHex } from '../events/color-utils';
import { GROUP_OPTIONS, GroupBy, SORT_OPTIONS, SortBy, buildLegend } from './legend-model';

const STORAGE_KEY = 'wt.legend';
// Movebank's times are UTC, and a date shown in the viewer's zone could land on the day before.
const DATE = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' });

/**
 * Lists the animals on the map, grouped and sorted as asked, with the color of each one's track. Clicking a name switches
 * that animal off or on, which is the quickest way to see who is who in a crowd of tracks. The arrow opens what is
 * known about an animal, and the controls that belong to it alone.
 */
@Component({
  selector: 'app-legend',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgIcon, AnimalSummaryComponent],
  viewProviders: [provideIcons({ lucideSearch, lucideVideo, lucideChevronDown, lucideChevronRight, lucideChevronUp, lucideCrosshair, lucideEye, lucideEyeOff, lucideRotateCcw })],
  template: `
    @if (animals().length > 0) {
      <section [class]="sectionClass()" aria-label="Animals on the map">
        @if (sheet() && open()) {
          <!-- On a phone the open legend is a sheet over the bottom of the map: pull this handle down (or tap it) to put it away. -->
          <div role="separator" aria-orientation="horizontal" aria-label="Close the legend" tabindex="0"
            class="flex h-5 shrink-0 cursor-grab touch-none items-center justify-center"
            (pointerdown)="onSwipeStart($event)" (pointerup)="onSwipeEnd($event, 'down')" (pointercancel)="swipeFrom = null"
            (keydown.enter)="open.set(false)" (keydown.escape)="open.set(false)" (keydown.arrowDown)="open.set(false)">
            <span class="h-1 w-10 rounded-full bg-muted-foreground/40"></span>
          </div>
        }
        <header class="flex items-center gap-1 px-2.5 py-1.5">
          <button type="button" class="flex min-w-0 flex-1 items-center gap-1.5 text-left font-medium" [attr.aria-expanded]="open()"
            [class.touch-none]="sheet() && !open()"
            (pointerdown)="sheet() && !open() && onSwipeStart($event)" (pointerup)="sheet() && !open() && onSwipeEnd($event, 'up')" (pointercancel)="swipeFrom = null"
            (click)="onToggle()">
            <span class="truncate">{{ sheet() && !open() ? 'Animals' : 'Animals on the map' }}</span>
            <span class="text-muted-foreground">{{ visibleCount() }}/{{ animals().length }}</span>
            <ng-icon [name]="open() ? 'lucideChevronDown' : 'lucideChevronUp'" class="ml-auto shrink-0 text-muted-foreground" />
          </button>
          <button type="button" class="shrink-0 rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground" [class.hidden]="sheet() && !open()"
            [attr.aria-label]="allHidden() ? 'Show every animal' : 'Hide every animal'" [title]="allHidden() ? 'Show all' : 'Hide all'"
            (click)="toggleAll()">
            <ng-icon [name]="allHidden() ? 'lucideEye' : 'lucideEyeOff'" />
          </button>
        </header>

        @if (open()) {
          <div class="grid grid-cols-2 gap-1.5 border-t px-2.5 py-2">
            <div class="col-span-2">
              <label class="wt-field-label" for="color-by">Color by</label>
              <select id="color-by" class="wt-select !h-7 !text-xs" [disabled]="!colored()" (change)="selectColorBy($event)">
                @for (option of colorByOptions(); track option.value) {
                  <option [value]="option.value" [selected]="option.value === colorBy()">{{ option.label }}</option>
                }
              </select>
              @if (!colored()) {
                <p class="mt-1 text-[11px] text-muted-foreground">Colors apply to the arc, line, path and scatterplot layers.</p>
              }
            </div>
            <div>
              <label class="wt-field-label" for="group-by">Group</label>
              <select id="group-by" class="wt-select !h-7 !text-xs" (change)="selectGroup($event)">
                @for (option of groupOptions(); track option.value) {
                  <option [value]="option.value" [selected]="option.value === groupBy()">{{ option.label }}</option>
                }
              </select>
            </div>
            <div>
              <label class="wt-field-label" for="sort-by">Sort</label>
              <select id="sort-by" class="wt-select !h-7 !text-xs" (change)="selectSort($event)">
                @for (option of sortOptions; track option.value) {
                  <option [value]="option.value" [selected]="option.value === sortBy()">{{ option.label }}</option>
                }
              </select>
            </div>
          </div>

          @if (colored()) {
            @switch (colorBy()) {
              @case ('altitude') {
                <div class="border-t px-2.5 py-2" aria-label="Altitude colors">
                  <div class="h-2 rounded-full" [style.background]="altitudeGradient"></div>
                  <div class="mt-1 flex justify-between text-[10px] text-muted-foreground">
                    @for (stop of altitudeStops; track stop.m) { <span>{{ stop.m }}{{ $last ? '+' : '' }}</span> }
                    <span>m</span>
                  </div>
                </div>
              }
              @case ('deviceSpeed') {
                <div class="border-t px-2.5 py-2" aria-label="Device speed colors">
                  <div class="h-2 rounded-full" [style.background]="speedGradient"></div>
                  <div class="mt-1 flex justify-between text-[10px] text-muted-foreground">
                    @for (stop of speedStops; track stop.kmh) { <span>{{ stop.kmh }}{{ $last ? '+' : '' }}</span> }
                    <span>km/h</span>
                  </div>
                </div>
              }
              @case ('speed') {
                <div class="border-t px-2.5 py-2" aria-label="Speed colors">
                  <div class="h-2 rounded-full" [style.background]="speedGradient"></div>
                  <div class="mt-1 flex justify-between text-[10px] text-muted-foreground">
                    @for (stop of speedStops; track stop.kmh) { <span>{{ stop.kmh }}{{ $last ? '+' : '' }}</span> }
                    <span>km/h</span>
                  </div>
                </div>
              }
              @case ('hour') {
                <div class="border-t px-2.5 py-2" aria-label="Time of day colors">
                  <div class="flex h-3 overflow-hidden rounded-full">
                    @for (hour of hours; track hour) { <span class="flex-1" [style.backgroundColor]="rgb(hourColor(hour))" [title]="hour + ':00 UTC'"></span> }
                  </div>
                  <div class="mt-1 flex justify-between text-[10px] text-muted-foreground"><span>0</span><span>6</span><span>12</span><span>18</span><span>24 h UTC</span></div>
                </div>
              }
              @case ('month') {
                <div class="grid grid-cols-12 gap-px border-t px-2.5 py-2" aria-label="Month colors">
                  @for (month of months; track month; let i = $index) {
                    <span class="grid h-5 place-items-center rounded-sm text-[9px] font-medium text-black/70" [style.backgroundColor]="rgb(monthColor(i))" [title]="month">{{ month[0] }}</span>
                  }
                </div>
              }
              @case ('sex') {
                <ul class="flex flex-wrap gap-x-3 gap-y-1 border-t px-2.5 py-2" aria-label="Sex colors">
                  @for (entry of key(); track entry.label) {
                    <li class="flex items-center gap-1.5"><span class="size-2.5 rounded-full" [style.backgroundColor]="rgb(entry.color)"></span>{{ entry.label }}</li>
                  }
                </ul>
              }
              @default {
                @if (key().length > 0) {
                  <ul class="flex flex-wrap gap-x-3 gap-y-1 border-t px-2.5 py-2" aria-label="Colors">
                    @for (entry of key(); track entry.label) {
                      <li class="flex items-center gap-1.5"><span class="size-2.5 rounded-full" [style.backgroundColor]="rgb(entry.color)"></span>{{ entry.label }}</li>
                    }
                    <li class="flex items-center gap-1.5 text-muted-foreground"><span class="size-2.5 rounded-full" style="background: rgb(148 163 184)"></span>Not known</li>
                  </ul>
                }
              }
              @case ('taxon') {
                <ul class="flex flex-wrap gap-x-3 gap-y-1 border-t px-2.5 py-2" aria-label="Species colors">
                  @for (entry of key(); track entry.label) {
                    <li class="flex items-center gap-1.5"><span class="size-2.5 rounded-full" [style.backgroundColor]="rgb(entry.color)"></span><i>{{ entry.label }}</i></li>
                  } @empty {
                    <li class="text-muted-foreground">Movebank has no species for these animals.</li>
                  }
                </ul>
              }
            }
          }

          @if (animals().length > 6) {
            <div class="relative border-t px-2.5 py-1.5">
              <ng-icon name="lucideSearch" class="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-muted-foreground" />
              <input type="search" class="wt-select !h-7 !pl-7 !text-xs" placeholder="Find an animal" aria-label="Find an animal"
                [value]="query()" (input)="query.set($any($event.target).value)" (keydown.enter)="flyToFirstMatch()" />
            </div>
          }
          <div class="overflow-y-auto border-t px-1 py-1" [class.max-h-[max(8rem,min(38vh,calc(100vh-42rem)))]]="!sheet()" (mouseleave)="state.setFocused(null)">
            @for (group of groups(); track group.key) {
              @if (group.label) {
                <div class="flex items-center justify-between px-1.5 pt-1.5 pb-0.5 text-[11px] text-muted-foreground">
                  <span class="truncate">{{ group.label }} · {{ group.animals.length }}</span>
                  <button type="button" class="rounded-md p-0.5 hover:bg-accent hover:text-foreground" [attr.aria-label]="'Show or hide ' + group.label"
                    (click)="state.toggleGroup(group.animals)">
                    <ng-icon [name]="groupHidden(group.animals) ? 'lucideEyeOff' : 'lucideEye'" />
                  </button>
                </div>
              }
              <ul>
                @for (animal of group.animals; track animal) {
                  <li class="group rounded-md" [class.bg-accent]="expanded() === animal" (mouseenter)="state.setFocused(animal)">
                    <div class="flex items-center gap-0.5 rounded-md hover:bg-accent">
                      <button type="button" class="flex min-w-0 flex-1 items-center gap-2 rounded-md px-1.5 py-1 text-left"
                        [attr.aria-pressed]="!isHidden(animal)" (click)="state.toggleIndividual(animal)">
                        <span class="size-2.5 shrink-0 rounded-full border-2"
                          [style.borderColor]="swatch(animal)" [style.backgroundColor]="isHidden(animal) ? 'transparent' : swatch(animal)"></span>
                        <span class="truncate" [class.text-muted-foreground]="isHidden(animal)" [class.line-through]="isHidden(animal)">{{ label(animal) }}</span>
                      </button>
                      <button type="button" class="shrink-0 rounded-md px-1.5 py-1 text-[10px] text-muted-foreground opacity-0 hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100"
                        [attr.aria-label]="'Show only ' + animal" (click)="state.isolateIndividual(animal)">only</button>
                      <button type="button" class="shrink-0 rounded-md p-1 text-muted-foreground hover:text-foreground"
                        [attr.aria-expanded]="expanded() === animal" [attr.aria-label]="'Details of ' + animal" (click)="toggleExpanded(animal)">
                        <ng-icon [name]="expanded() === animal ? 'lucideChevronDown' : 'lucideChevronRight'" />
                      </button>
                    </div>

                    @if (expanded() === animal) {
                      @let info = details().get(animal);
                      <div class="flex flex-col gap-2 px-2 pt-1 pb-2">
                        @if (info) {
                          <app-animal-summary [stats]="expandedStats()" />
                          <dl class="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
                            @if (info.nickName) { <dt class="text-muted-foreground">Nickname</dt><dd>{{ info.nickName }}</dd> }
                            @if (info.taxon) { <dt class="text-muted-foreground">Species</dt><dd><i>{{ info.taxon }}</i></dd> }
                            @if (info.groupId) { <dt class="text-muted-foreground">Group</dt><dd>{{ info.groupId }}</dd> }
                            @if (info.lifeStage) { <dt class="text-muted-foreground">Life stage</dt><dd>{{ info.lifeStage }}</dd> }
                            @if (info.reproductiveCondition) { <dt class="text-muted-foreground">Condition</dt><dd>{{ info.reproductiveCondition }}</dd> }
                            @if (info.sex) { <dt class="text-muted-foreground">Sex</dt><dd>{{ sexName(info) }}</dd> }
                            @if (period(info); as text) { <dt class="text-muted-foreground">Tracked</dt><dd>{{ text }}</dd> }
                            @if (info.eventCount !== undefined) { <dt class="text-muted-foreground">Events</dt><dd>{{ info.eventCount.toLocaleString() }}@if (info.eventCount < SPARSE_EVENTS) { <span class="text-amber-500"> · too few for a track</span> }</dd> }
                            @if ((info.deploymentCount ?? 0) > 1) { <dt class="text-muted-foreground">Tags</dt><dd>{{ info.deploymentCount }} (re-tagged)</dd> }
                            @if (info.mortalityMs !== undefined) { <dt class="text-muted-foreground">Died</dt><dd>{{ date(info.mortalityMs) }}{{ info.mortalityType ? ' (' + info.mortalityType + ')' : '' }}</dd> }
                          </dl>
                        } @else {
                          <app-animal-summary [stats]="expandedStats()" />
                          <p class="text-muted-foreground">Movebank has no more details about this animal.</p>
                        }
                        <div class="flex items-center gap-2">
                          <input type="color" class="size-6 shrink-0 cursor-pointer rounded-md border bg-transparent p-0.5 disabled:cursor-not-allowed disabled:opacity-40"
                            [attr.aria-label]="'Color of ' + animal" [value]="hex(animal)" [disabled]="!colored() || perSegment()"
                            (input)="pickColor(animal, $event)" />
                          <span class="flex-1 text-muted-foreground">{{ perSegment() ? 'Colored by ' + colorBy() : 'Track color' }}</span>
                          @if (state.colorOverrides().has(animal)) {
                            <button type="button" class="rounded-md p-1 text-muted-foreground hover:text-foreground" aria-label="Use the automatic color"
                              title="Use the automatic color" (click)="state.setColorOverride(animal, null)"><ng-icon name="lucideRotateCcw" /></button>
                          }
                          <button type="button" class="flex items-center gap-1 rounded-md px-1.5 py-1 text-muted-foreground hover:bg-background hover:text-foreground"
                            [attr.aria-label]="'Zoom to ' + animal" (click)="zoomTo(animal)">
                            <ng-icon name="lucideCrosshair" /> Zoom to
                          </button>
                          @if (canFollow()) {
                            <button type="button" class="flex items-center gap-1 rounded-md px-1.5 py-1 hover:bg-background hover:text-foreground"
                              [class]="state.followed() === animal ? 'text-highlight' : 'text-muted-foreground'" [attr.aria-pressed]="state.followed() === animal"
                              [attr.aria-label]="'Follow ' + animal + ' during playback'" (click)="toggleFollow(animal)">
                              <ng-icon name="lucideVideo" /> Follow
                            </button>
                          }
                        </div>
                      </div>
                    }
                  </li>
                }
              </ul>
            }
          </div>

          @if (state.hiddenIndividuals().size > 0) {
            <button type="button" class="w-full border-t px-2.5 py-1.5 text-left text-highlight hover:underline" (click)="state.showAllIndividuals()">Show all</button>
          }
        }
      </section>
    }
  `,
})
export class LegendComponent {
  protected readonly state = inject(MapStateService);
  private readonly overlay = inject(OverlayStateService);
  private readonly layout = inject(LayoutStateService);
  private readonly mapControl = inject(MapControlService);
  private readonly playback = inject(PlaybackService);

  // Group, life stage and condition are offered once some animal has them, and an animal that has none can still be handed the choice a past visit saved.
  private readonly available = computed(() => categoriesAvailable(this.state.animalDetails()));
  protected readonly colorByOptions = computed(() => COLOR_BY_OPTIONS.filter(option => {
    if (option.value === this.colorBy()) return true;
    const measure = MEASURE_OF[option.value];
    if (measure !== undefined) return measure === 'altitudeM' ? (this.state.eventSummary()?.hasAltitude ?? false) : (this.state.eventSummary()?.hasDeviceSpeed ?? false);
    const category = categoryOfMode(option.value);
    return category === undefined || this.available().has(category);
  }));
  protected readonly groupOptions = computed(() => GROUP_OPTIONS.filter(option =>
    option.value === 'none' || this.available().has(option.value) || option.value === this.groupBy()));
  protected readonly sortOptions = SORT_OPTIONS;
  protected readonly SPARSE_EVENTS = 10;
  protected readonly speedStops = SPEED_STOPS;
  protected readonly altitudeStops = ALTITUDE_STOPS;
  protected readonly altitudeGradient = `linear-gradient(to right, ${ALTITUDE_STOPS.map((stop, i) => `rgb(${stop.color.join(' ')}) ${(i / (ALTITUDE_STOPS.length - 1)) * 100}%`).join(', ')})`;
  protected readonly months = MONTH_NAMES;
  protected readonly monthColor = monthColor;
  protected readonly hourColor = hourColor;
  protected readonly hours = Array.from({ length: 24 }, (_, hour) => hour);
  protected readonly speedGradient = `linear-gradient(to right, ${SPEED_STOPS.map((stop, i) => `rgb(${stop.color.join(' ')}) ${(i / (SPEED_STOPS.length - 1)) * 100}%`).join(', ')})`;

  private readonly stored = readStored<{ groupBy: GroupBy; sortBy: SortBy }>(STORAGE_KEY);
  /** Starts folded on a phone, where the map is small. */
  protected readonly open = signal(!this.layout.isMobile());
  /** On a phone the legend is a chip that opens into a sheet from the bottom, instead of a card at the top. */
  protected readonly sheet = this.layout.isMobile;
  protected readonly sectionClass = computed(() => {
    const base = 'rounded-xl border bg-card text-xs shadow-xl shadow-black/25';
    if (!this.sheet()) return `w-64 ${base}`;
    return this.open() ? `fixed inset-x-2 bottom-2 z-40 flex max-h-[72dvh] flex-col overflow-y-auto ${base}` : `w-fit ${base}`;
  });

  /** Where a swipe started, and whether the click that follows it should be ignored because it was one. */
  protected swipeFrom: number | null = null;
  private swiped = false;
  protected onSwipeStart(event: PointerEvent): void {
    this.swipeFrom = event.clientY;
    this.swiped = false;
  }
  protected onSwipeEnd(event: PointerEvent, direction: 'up' | 'down'): void {
    const from = this.swipeFrom;
    this.swipeFrom = null;
    if (from === null) return;
    const moved = event.clientY - from;
    if (direction === 'up' && moved < -24) { this.swiped = true; this.open.set(true); }
    if (direction === 'down') this.open.set(false);
  }
  /** A tap opens or folds the legend, unless the same gesture was a swipe that has just done it. */
  protected onToggle(): void {
    if (this.swiped) { this.swiped = false; return; }
    this.open.set(!this.open());
  }
  protected readonly groupBy = signal<GroupBy>(GROUP_OPTIONS.some(o => o.value === this.stored.groupBy) ? this.stored.groupBy! : 'none');
  protected readonly sortBy = signal<SortBy>(SORT_OPTIONS.some(o => o.value === this.stored.sortBy) ? this.stored.sortBy! : 'name');
  protected readonly expanded = signal<string | null>(null);

  protected readonly colorBy = this.overlay.colorBy;
  protected readonly details = this.state.animalDetails;
  protected readonly animals = computed(() => [...(this.state.eventSummary()?.currentIndividuals ?? [])]);
  protected readonly query = signal('');
  protected readonly groups = computed(() => {
    const needle = this.query().trim().toLowerCase();
    const matches = needle === '' ? this.animals() : this.animals().filter(animal => this.label(animal).toLowerCase().includes(needle));
    return buildLegend(matches, this.details(), this.groupBy(), this.sortBy());
  });
  protected readonly visibleCount = computed(() => this.animals().filter(animal => !this.isHidden(animal)).length);
  protected readonly allHidden = computed(() => this.animals().length > 0 && everyoneHidden(this.animals(), this.state.hiddenIndividuals()));
  /** Only the layers that draw tracks and dots take colors. */
  protected readonly colored = computed(() =>
    [LayerType.Arc, LayerType.Line, LayerType.Path, LayerType.Scatterplot, LayerType.Trips].includes(this.overlay.currentLayer()));
  protected readonly perSegment = computed(() => isPerSegment(this.colorBy()));
  private readonly resolve = computed(() => makeColorResolver(this.colorBy(), this.details(), this.state.colorOverrides(), this.overlay.uniformColor()));
  protected readonly key = computed(() => groupKey(this.colorBy(), this.details()));

  constructor() {
    effect(() => {
      const prefs = { groupBy: this.groupBy(), sortBy: this.sortBy() };
      untracked(() => writeStored(STORAGE_KEY, prefs));
    });
    // A new request replaces the animals, so an open card would point at one that may be gone.
    effect(() => {
      const present = this.animals();
      untracked(() => {
        const open = this.expanded();
        if (open !== null && !present.includes(open)) this.expanded.set(null);
      });
    });
  }

  protected isHidden(animal: string): boolean {
    return this.state.hiddenIndividuals().has(animal);
  }

  protected groupHidden(group: readonly string[]): boolean {
    return everyoneHidden(group, this.state.hiddenIndividuals());
  }

  /** The nickname next to the identifier, when there is one that says something more. */
  protected label(animal: string): string {
    const nick = this.details().get(animal)?.nickName;
    return nick && nick !== animal ? `${animal} · ${nick}` : animal;
  }

  protected swatch(animal: string): string {
    if (!this.colored() || this.perSegment()) return 'var(--muted-foreground)';
    return this.rgb(this.resolve()(animal)[0]);
  }

  protected rgb(color: ArrayLike<number>): string {
    return `rgb(${color[0]} ${color[1]} ${color[2]})`;
  }

  protected hex(animal: string): string {
    return rgbaToHex(this.resolve()(animal)[0]);
  }

  protected sexName(animal: Animal): string {
    return normalizeSex(animal.sex) === 'unknown' ? (animal.sex ?? 'Unknown') : normalizeSex(animal.sex);
  }

  protected date(ms: number): string {
    return DATE.format(new Date(ms));
  }

  protected period(animal: Animal): string | undefined {
    if (animal.startMs === undefined || animal.endMs === undefined) return undefined;
    return `${this.date(animal.startMs)} to ${this.date(animal.endMs)}`;
  }

  protected toggleAll(): void {
    if (this.allHidden()) this.state.showAllIndividuals();
    else this.state.hideAllIndividuals();
  }

  protected toggleExpanded(animal: string): void {
    this.expanded.set(this.expanded() === animal ? null : animal);
  }

  /** Only the playing layers have a moving animal to follow. */
  protected canFollow(): boolean {
    return this.overlay.currentLayer() === LayerType.Trips;
  }

  protected toggleFollow(animal: string): void {
    const on = this.state.followed() !== animal;
    this.state.setFollowed(on ? animal : null);
    if (on) {
      if (this.isHidden(animal)) this.state.toggleIndividual(animal);
      this.playback.play();
    }
  }

  /** What the open animal did in the window; worked out again only when the animal, the window or the events change. */
  protected readonly expandedStats = computed(() => {
    const animal = this.expanded();
    this.state.timeWindow();
    this.state.eventSummary();
    return animal === null ? null : this.mapControl.statsFor(animal);
  });

  /** Enter in the search box goes to the first animal that matches. */
  protected flyToFirstMatch(): void {
    const first = this.groups()[0]?.animals[0];
    if (first === undefined) return;
    this.expanded.set(first);
    this.zoomTo(first);
  }

  protected zoomTo(animal: string): void {
    if (this.isHidden(animal)) this.state.toggleIndividual(animal);
    this.mapControl.fitAnimal(animal);
  }

  protected pickColor(animal: string, event: Event): void {
    this.state.setColorOverride(animal, hexToRgba((event.target as HTMLInputElement).value));
  }

  protected selectColorBy(event: Event): void {
    this.overlay.setColorBy((event.target as HTMLSelectElement).value as ColorBy);
  }

  protected selectGroup(event: Event): void {
    this.groupBy.set((event.target as HTMLSelectElement).value as GroupBy);
  }

  protected selectSort(event: Event): void {
    this.sortBy.set((event.target as HTMLSelectElement).value as SortBy);
  }
}
