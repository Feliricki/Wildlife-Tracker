import { ChangeDetectionStrategy, Component, computed, ElementRef, inject, signal, viewChild } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideChevronDown, lucideChevronUp, lucideClock, lucidePause, lucidePlay, lucideFastForward, lucideRepeat, lucideRotateCcw, lucideSkipBack, lucideSkipForward } from '@ng-icons/lucide';
import { makeColorResolver, isPerSegment } from '../deck-gl/color-by';
import type { TimeWindow } from '../deck-gl/time-filter';
import { LayoutStateService } from '../services/layout-state.service';
import { MapControlService } from '../services/map-control.service';
import { MapStateService } from '../services/map-state.service';
import { PlaybackService } from '../services/playback.service';
import { AUTO, TRAILS, TrailId } from './playback-model';
import { OverlayStateService } from '../services/overlay-state.service';
import { dragEnd, dragStart, effectiveWindow, fractionOf, nudge, pan, selectBetween, timeAt } from './timeline-model';

type Grab = 'start' | 'end' | 'body' | 'new' | 'playhead';

interface Drag {
  grab: Grab;
  /** The time under the pointer when the drag began. */
  anchor: number;
  /** The window when the drag began. */
  window: TimeWindow;
}

const THREE_DAYS = 3 * 86_400_000;
// Built once: making a formatter is slow, and the playback clock formats a date on every frame.
const CLOCK = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });
const DAY = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' });

/**
 * One bar for each animal along a shared time axis, and a window over it. Everything the layers draw is limited to
 * the window, so it works as a time filter for every layer: drag its edges, drag it along, or drag across the strip to
 * start a new one. Clicking the strip clears it.
 */
@Component({
  selector: 'app-timeline',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgIcon],
  viewProviders: [provideIcons({ lucideChevronDown, lucideChevronUp, lucideClock, lucidePause, lucidePlay, lucideRepeat, lucideRotateCcw, lucideSkipBack, lucideSkipForward, lucideFastForward })],
  template: `
    @if (extent(); as extent) {
      <section class="w-full rounded-xl border bg-card text-xs shadow-xl shadow-black/25" aria-label="Time window">
        <header class="flex items-center gap-2 px-3 py-1.5">
          <button type="button" class="flex min-w-0 flex-1 items-center gap-2 text-left font-medium" [attr.aria-expanded]="open()"
            (click)="open.set(!open())">
            <ng-icon name="lucideClock" class="shrink-0 text-muted-foreground" />
            <span class="truncate">{{ rangeText() }}</span>
            <ng-icon [name]="open() ? 'lucideChevronDown' : 'lucideChevronUp'" class="ml-auto shrink-0 text-muted-foreground" />
          </button>
          @if (state.timeWindow()) {
            <button type="button" class="shrink-0 text-highlight hover:underline" (click)="state.setTimeWindow(null)">Show all time</button>
          }
        </header>

        @if (playback.active()) {
          <div class="flex flex-col gap-1.5 border-t px-3 py-1.5" role="group" aria-label="Playback">
            @if (playback.ready()) {
              <div class="flex items-center gap-2">
                <button type="button" class="flex size-7 shrink-0 items-center justify-center rounded-md bg-highlight text-background hover:opacity-90"
                  [attr.aria-label]="playback.playing() ? 'Pause' : 'Play'" (click)="playback.toggle()">
                  <ng-icon [name]="playback.playing() ? 'lucidePause' : 'lucidePlay'" />
                </button>
                <button type="button" class="flex size-7 shrink-0 items-center justify-center rounded-md border hover:bg-muted" aria-label="Back to the start"
                  (click)="playback.restart()"><ng-icon name="lucideRotateCcw" /></button>
                <button type="button" class="flex size-7 shrink-0 items-center justify-center rounded-md border hover:bg-muted" aria-label="Previous movement"
                  title="Back to when the animals last started moving ( [ )" (click)="playback.previousMovement()"><ng-icon name="lucideSkipBack" /></button>
                <button type="button" class="flex size-7 shrink-0 items-center justify-center rounded-md border hover:bg-muted" aria-label="Next movement"
                  title="Skip to the next time an animal moves ( ] )" (click)="playback.nextMovement()"><ng-icon name="lucideSkipForward" /></button>
                <input type="range" class="h-6 min-w-0 flex-1 cursor-pointer touch-none accent-[var(--highlight)]" aria-label="Playback position"
                  [min]="playback.range()?.[0] ?? 0" [max]="playback.range()?.[1] ?? 0" step="1" [value]="playback.time() ?? 0"
                  (input)="onSeek($event)" />
              </div>
              <!--
                The clock changes every frame, so it sits in a slot whose size comes from the layout (flex-1) and not from its
                text: a longer or shorter date can no longer resize the neighbours or make the row wrap and unwrap.
              -->
              <span class="h-4 truncate text-[11px] tabular-nums text-muted-foreground" aria-hidden="true">{{ playback.time() === null ? '' : moment(playback.time()!) }}</span>
              <div class="flex flex-wrap items-center gap-2">
                <button type="button" class="flex size-7 shrink-0 items-center justify-center rounded-md border hover:bg-muted"
                  [class.bg-highlight]="playback.loop()" [class.text-background]="playback.loop()" [attr.aria-pressed]="playback.loop()"
                  aria-label="Loop" title="Loop" (click)="playback.loop.set(!playback.loop())"><ng-icon name="lucideRepeat" /></button>
                <button type="button" class="flex size-7 shrink-0 items-center justify-center rounded-md border hover:bg-muted"
                  [class.bg-highlight]="playback.skipQuiet()" [class.text-background]="playback.skipQuiet()" [attr.aria-pressed]="playback.skipQuiet()"
                  aria-label="Skip quiet stretches" title="Jump over the stretches in which no animal moves" (click)="playback.skipQuiet.set(!playback.skipQuiet())"><ng-icon name="lucideFastForward" /></button>
                <select class="h-7 min-w-28 flex-1 rounded-md border bg-background px-1 text-xs" aria-label="Playback speed" (change)="onSpeed($event)">
                  <option [value]="auto" [selected]="playback.rateChoice() === auto">Auto ({{ playback.autoRate().label }})</option>
                  @for (rate of playback.rates(); track rate.id) {
                    <option [value]="rate.id" [selected]="playback.rateChoice() === rate.id">{{ rate.label }}</option>
                  }
                </select>
                <select class="h-7 w-[6.5rem] shrink-0 rounded-md border bg-background px-1 text-xs" aria-label="Trail length" (change)="onTrail($event)">
                  @for (trail of trails; track trail.id) {
                    <option [value]="trail.id" [selected]="trail.id === playback.trail()">{{ trail.label }}</option>
                  }
                </select>
              </div>
            } @else {
              <span class="text-muted-foreground">Playback starts once every event has arrived…</span>
            }
          </div>
        }

        @if (open()) {
          <div class="border-t px-3 pt-2 pb-2.5">
            <!-- The brush: the whole extent, with the window on it. -->
            <div class="ml-[5.5rem] select-none">
              <div #track class="relative h-6 cursor-crosshair touch-none rounded-md bg-muted" (pointerdown)="onDown($event)"
                (pointermove)="onMove($event)" (pointerup)="onUp($event)" (pointercancel)="onUp($event)">
                <div data-grab="body" class="absolute inset-y-0 cursor-grab rounded-md border border-highlight bg-highlight/20 active:cursor-grabbing"
                  [style.left.%]="left()" [style.width.%]="width()"></div>
                <div data-grab="start" role="slider" tabindex="0" aria-label="Start of the time window" [attr.aria-valuemin]="extent.start"
                  [attr.aria-valuemax]="extent.end" [attr.aria-valuenow]="shown()[0]" [attr.aria-valuetext]="date(shown()[0])"
                  class="absolute inset-y-0 w-2.5 -translate-x-1/2 cursor-ew-resize rounded-sm bg-highlight outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  [style.left.%]="left()" (keydown)="onKey($event, 'start')"></div>
                @if (playhead() !== null) {
                  <!-- A thin line with a wide, invisible grip around it, so it can be dragged along the strip. -->
                  <div data-grab="playhead" class="absolute inset-y-[-3px] z-10 w-3 -translate-x-1/2 cursor-ew-resize" [style.left.%]="playhead()"
                    title="Drag to move the playback clock">
                    <div class="pointer-events-none mx-auto h-full w-0.5 rounded bg-foreground"></div>
                  </div>
                }
                <div data-grab="end" role="slider" tabindex="0" aria-label="End of the time window" [attr.aria-valuemin]="extent.start"
                  [attr.aria-valuemax]="extent.end" [attr.aria-valuenow]="shown()[1]" [attr.aria-valuetext]="date(shown()[1])"
                  class="absolute inset-y-0 w-2.5 -translate-x-1/2 cursor-ew-resize rounded-sm bg-highlight outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  [style.left.%]="left() + width()" (keydown)="onKey($event, 'end')"></div>
              </div>
              <div class="mt-0.5 flex justify-between text-[10px] text-muted-foreground">
                <span>{{ date(extent.start) }}</span><span>{{ date(extent.end) }}</span>
              </div>
            </div>

            <!-- One bar per animal. The shading is the window carried down over them. -->
            <div class="relative mt-1.5">
              <div class="pointer-events-none absolute inset-y-0 right-0 left-[5.5rem]" aria-hidden="true">
                <div class="absolute inset-y-0 border-x border-highlight/60 bg-highlight/10" [style.left.%]="left()" [style.width.%]="width()"></div>
                @if (playhead() !== null) {
                  <div class="absolute inset-y-0 w-px bg-foreground/70" [style.left.%]="playhead()"></div>
                }
              </div>
              <ul class="flex max-h-24 flex-col gap-1 overflow-y-auto" aria-label="When each animal was tracked">
                @for (row of rows(); track row.id) {
                  <li class="flex items-center gap-2" [class.opacity-35]="row.hidden" (mouseenter)="state.setFocused(row.id)" (mouseleave)="state.setFocused(null)">
                    <button type="button" class="w-20 shrink-0 truncate text-left text-[11px] text-muted-foreground hover:text-foreground hover:underline"
                      [title]="'Zoom to ' + row.id" [attr.aria-label]="'Zoom to ' + row.id" (click)="zoomTo(row.id)">{{ row.id }}</button>
                    <span class="relative h-2 flex-1 rounded-full bg-muted/60">
                      <span class="absolute inset-y-0 rounded-full" [style.left.%]="row.left" [style.width.%]="row.width"
                        [style.backgroundColor]="row.color" [title]="row.id + ': ' + row.text"></span>
                    </span>
                  </li>
                }
              </ul>
            </div>
          </div>
        }
      </section>
    }
  `,
})
export class TimelineComponent {
  protected readonly state = inject(MapStateService);
  protected readonly playback = inject(PlaybackService);
  protected readonly auto = AUTO;
  protected readonly trails = TRAILS;
  private readonly overlay = inject(OverlayStateService);
  private readonly mapControl = inject(MapControlService);
  private readonly layout = inject(LayoutStateService);
  private readonly track = viewChild<ElementRef<HTMLElement>>('track');

  /** Starts folded on a phone, where the map is small. */
  protected readonly open = signal(!this.layout.isMobile());
  protected readonly extent = this.state.timeExtent;
  private drag: Drag | null = null;

  /** The window, or all of it when there is none. */
  protected readonly shown = computed<TimeWindow>(() => {
    const extent = this.extent();
    return this.state.timeWindow() ?? (extent ? [extent.start, extent.end] : [0, 0]);
  });
  protected readonly left = computed(() => this.extent() ? fractionOf(this.extent()!, this.shown()[0]) * 100 : 0);
  protected readonly width = computed(() => this.extent() ? (fractionOf(this.extent()!, this.shown()[1]) - fractionOf(this.extent()!, this.shown()[0])) * 100 : 100);

  protected readonly rangeText = computed(() => {
    const [start, end] = this.shown();
    return this.state.timeWindow() ? `${this.date(start)} to ${this.date(end)}` : `All time · ${this.date(start)} to ${this.date(end)}`;
  });

  private readonly resolve = computed(() =>
    makeColorResolver(this.overlay.colorBy(), this.state.animalDetails(), this.state.colorOverrides(), this.overlay.uniformColor()));

  protected readonly rows = computed(() => {
    const extent = this.extent();
    if (!extent) return [];
    const spans = this.state.eventSummary()?.spans ?? new Map();
    const hidden = this.state.hiddenIndividuals();
    const plain = isPerSegment(this.overlay.colorBy());
    const resolve = this.resolve();
    return [...spans]
      .sort(([, a], [, b]) => a.start - b.start)
      .map(([id, span]) => {
        const from = fractionOf(extent, span.start) * 100;
        const to = fractionOf(extent, span.end) * 100;
        const [r, g, b] = plain ? [148, 163, 184] : resolve(id)[0];
        return {
          id, left: from, width: Math.max(to - from, 0.8), hidden: hidden.has(id),
          color: `rgb(${r} ${g} ${b})`, text: `${this.date(span.start)} to ${this.date(span.end)}`,
        };
      });
  });

  /** Where the playback clock is on the strip, as a percentage, or null when nothing is playing. */
  protected readonly playhead = computed(() => {
    const extent = this.extent();
    const time = this.playback.time();
    return extent && time !== null && this.playback.active() ? fractionOf(extent, time) * 100 : null;
  });

  protected moment(ms: number): string {
    return CLOCK.format(ms);
  }

  protected zoomTo(animal: string): void {
    if (this.state.hiddenIndividuals().has(animal)) this.state.toggleIndividual(animal);
    this.mapControl.fitAnimal(animal);
  }

  protected onSeek(event: Event): void {
    this.playback.seek(Number((event.target as HTMLInputElement).value));
  }

  protected onSpeed(event: Event): void {
    this.playback.rateChoice.set((event.target as HTMLSelectElement).value);
  }

  protected onTrail(event: Event): void {
    this.playback.trail.set((event.target as HTMLSelectElement).value as TrailId);
  }

  protected date(ms: number): string {
    const extent = this.extent();
    const short = extent !== null && extent.end - extent.start < THREE_DAYS;
    return (short ? CLOCK : DAY).format(ms);
  }

  protected onDown(event: PointerEvent): void {
    const extent = this.extent();
    const track = this.track()?.nativeElement;
    if (!extent || !track) return;

    const grab = ((event.target as HTMLElement).closest('[data-grab]') as HTMLElement | null)?.dataset['grab'] as Grab | undefined ?? 'new';
    this.drag = { grab, anchor: this.timeUnder(event), window: this.shown() };
    track.setPointerCapture(event.pointerId);
    // The handles and the window are focusable, but dragging them should not move the page or select text.
    event.preventDefault();
  }

  protected onMove(event: PointerEvent): void {
    const extent = this.extent();
    if (!extent || !this.drag) return;
    const time = this.timeUnder(event);
    const { grab, anchor, window } = this.drag;

    if (grab === 'playhead') {
      this.playback.seek(time);
      return;
    }
    let next: TimeWindow | null;
    if (grab === 'start') next = dragStart(extent, window, time);
    else if (grab === 'end') next = dragEnd(extent, window, time);
    else if (grab === 'body') next = pan(extent, window, time - anchor);
    else next = selectBetween(extent, anchor, time);
    this.state.setTimeWindow(next && effectiveWindow(extent, next));
  }

  protected onUp(event: PointerEvent): void {
    this.drag = null;
    this.track()?.nativeElement.releasePointerCapture?.(event.pointerId);
  }

  protected onKey(event: KeyboardEvent, edge: 'start' | 'end'): void {
    const extent = this.extent();
    if (!extent || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
    const share = (event.key === 'ArrowRight' ? 1 : -1) * (event.shiftKey ? 0.1 : 0.01);
    this.state.setTimeWindow(effectiveWindow(extent, nudge(extent, this.shown(), edge, share)));
    event.preventDefault();
  }

  private timeUnder(event: PointerEvent): number {
    const rect = this.track()!.nativeElement.getBoundingClientRect();
    return timeAt(this.extent()!, rect.width === 0 ? 0 : (event.clientX - rect.left) / rect.width);
  }
}
