import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import type { PlaybackFrame } from '../deck-gl/deck-overlay.controller';
import { LayerType, isAggregationLayer } from '../deck-gl/layer-type';
import { AUTO, Rate, TrailId, advance, autoRate, clampTime, ratesFor, resumeFrom, trailLength } from '../shell/playback-model';
import { nextMovement, previousMovement, skipQuiet } from '../shell/movement';
import { MapControlService } from './map-control.service';
import { MapStateService } from './map-state.service';
import { OverlayStateService } from './overlay-state.service';

/**
 * The playback clock of the trips layer. It only runs once every event has arrived (before that, animals would be
 * missing from the replay), and it stays inside the time window when there is one.
 */
@Injectable({ providedIn: 'root' })
export class PlaybackService {
  private readonly map = inject(MapStateService);
  private readonly overlay = inject(OverlayStateService);
  private readonly mapControl = inject(MapControlService);

  /** A rate's id, or Auto. */
  readonly rateChoice = signal<string>(AUTO);
  readonly trail = signal<TrailId>('medium');
  /** When on, the clock starts over at the end instead of stopping. */
  readonly loop = signal(false);
  /** When on, the clock jumps over the stretches in which no animal moves. */
  readonly skipQuiet = signal(false);
  private readonly _playing = signal(false);
  readonly playing = this._playing.asReadonly();
  private readonly _time = signal<number | null>(null);
  /** The moment shown, in Unix milliseconds. */
  readonly time = this._time.asReadonly();

  /** The trips layer is drawn, or one of the heat layers, which then show where the animals were just before the clock. */
  readonly active = computed(() => {
    const layer = this.overlay.currentLayer();
    return layer === LayerType.Trips || isAggregationLayer(layer);
  });
  /** Every event has arrived, so the replay is complete. */
  readonly ready = computed(() => this.map.streamStatus() === 'standby' && (this.map.eventSummary()?.numberOfEvents ?? 0) > 0);
  /** What playback runs through: the time window, or everything. */
  readonly range = computed<readonly [number, number] | null>(() => {
    const window = this.map.timeWindow();
    if (window) return window;
    const extent = this.map.timeExtent();
    return extent ? [extent.start, extent.end] : null;
  });
  /** The rates worth offering: those that last a few seconds at least over the range. */
  readonly rates = computed(() => {
    const range = this.range();
    return ratesFor(range ? range[1] - range[0] : 0);
  });
  /** What Auto comes to: the pace at which a typical animal's track takes about 40 seconds. */
  readonly autoRate = computed(() => autoRate(this.map.eventSummary()?.spans.values() ?? [], this.rates()));
  /** The rate in use: the one chosen, if the range still allows it, else Auto's. */
  readonly rate = computed<Rate>(() => {
    const choice = this.rateChoice();
    return choice === AUTO ? this.autoRate() : this.rates().find(rate => rate.id === choice) ?? this.autoRate();
  });
  readonly trailMs = computed(() => trailLength(this.trail(), this.rate()));

  /** What the map is told: null until there is something to play. */
  readonly frame = computed<PlaybackFrame | null>(() => {
    const time = this._time();
    return this.active() && this.ready() && time !== null ? { time, trailMs: this.trailMs() } : null;
  });

  private raf: number | undefined;
  private last: number | undefined;

  constructor() {
    // Not playable: pause. Playable again (new data, or the layer was chosen): begin at the start of the range.
    effect(() => {
      const ready = this.ready() && this.active();
      const range = this.range();
      untracked(() => {
        if (!ready || range === null) {
          this.pause();
          this._time.set(null);
        } else {
          const time = this._time();
          this._time.set(time === null ? range[0] : clampTime(time, range));
        }
      });
    });
  }

  toggle(): void {
    if (this._playing()) this.pause();
    else this.play();
  }

  play(): void {
    const range = this.range();
    if (!this.ready() || range === null || this._playing()) return;
    this._time.set(resumeFrom(this._time(), range));
    this._playing.set(true);
    this.last = undefined;
    this.raf = requestAnimationFrame(this.tick);
  }

  pause(): void {
    this._playing.set(false);
    if (this.raf !== undefined) cancelAnimationFrame(this.raf);
    this.raf = undefined;
  }

  /** Back to the start of the range. */
  restart(): void {
    const range = this.range();
    if (range !== null) this._time.set(range[0]);
  }

  /** Moves the clock by a share of the range (negative goes back), and pauses nothing. */
  step(share: number): void {
    const range = this.range();
    const time = this._time();
    if (range === null || time === null) return;
    this._time.set(clampTime(time + (range[1] - range[0]) * share, range));
  }

  /** Jumps to the next time an animal starts moving after a quiet stretch; to the end if there is none. */
  nextMovement(): void {
    const range = this.range();
    const time = this._time();
    if (range === null || time === null) return;
    // With no later stretch there is nothing to skip to, so the clock stays where it is.
    const next = nextMovement(this.mapControl.movement(), time);
    if (next !== null) this._time.set(clampTime(next, range));
  }

  /** Back to the start of the stretch of movement being watched, or to the one before it. */
  previousMovement(): void {
    const range = this.range();
    const time = this._time();
    if (range === null || time === null) return;
    this._time.set(clampTime(previousMovement(this.mapControl.movement(), time) ?? range[0], range));
  }

  seek(time: number): void {
    const range = this.range();
    if (range !== null) this._time.set(clampTime(time, range));
  }

  private readonly tick = (now: number): void => {
    const range = this.range();
    const time = this._time();
    if (!this._playing() || range === null || time === null) return;

    const seconds = this.last === undefined ? 0 : Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    const moving = this.skipQuiet() ? skipQuiet(this.mapControl.movement(), time) : time;
    const next = advance(moving, seconds, this.rate().msPerSecond, range);
    this._time.set(next.time);
    if (next.ended && this.loop()) {
      this._time.set(range[0]);
      this.last = undefined;
      this.raf = requestAnimationFrame(this.tick);
    } else if (next.ended) this.pause();
    else this.raf = requestAnimationFrame(this.tick);
  };
}
