import { MapboxOverlay } from '@deck.gl/mapbox';
import type { Layer } from '@deck.gl/core';
import { computed, signal } from '@angular/core';
import type mapboxgl from 'mapbox-gl';
import type { TrackRequest } from '../studies/track-request';
import type { EventSummary } from '../events/event-summary';
import { clearIndividualColors } from './individual-colors';
import type { ControlChange, LayerOverrides } from './layer-control-change';
import { ColorBy, ColorOf, isPerSegment } from './color-by';
import type { ExportEvent } from '../studies/track-export';
import type { Interval } from '../shell/movement';
import { colorsFor } from './individual-colors';
import { createHeads, createLayers, createPinLayer, HEADS_ID, isTripsLayer, LayerColors, TripsPlayback } from './layer-factory';
import { Pinned, pinFor } from './pin';
import { computeMarkers, createMarkerLayers, Marker, Mortality, Origin } from './markers';
import { LayerType, isAggregationLayer, layerCategory } from './layer-type';
import { slidingWindow, type TimeWindow } from './time-filter';
import { type AnimalStats } from './animal-stats';
import { lodCeiling } from './point-lod';
import { TRIP_UNIT_MS, toTripUnits } from './trip-units';
import { renderTooltip } from './tooltip';
import { TrackStore } from './track-store';
import type { StreamErrorReason, WorkerRequest, WorkerResponse } from './track-types';

export type StreamStatus = 'standby' | 'streaming' | 'error';

/** What went wrong with the last stream. */
/** Where the playback clock stands: a moment in Unix milliseconds, and how long a trail is. */
export interface PlaybackFrame {
  time: number;
  trailMs: number;
}

export interface StreamFailure {
  reason: StreamErrorReason;
  detail?: string;
}

const EMPTY_SUMMARY: EventSummary = { numberOfEvents: 0, numberOfIndividuals: 0, currentIndividuals: new Set(), timeExtent: null, spans: new Map(), hasAltitude: false, hasDeviceSpeed: false };

/**
 * Owns the deck.gl overlay on a Mapbox map. A web worker streams the events and encodes them into buffers;
 * this class stores what arrives and keeps the overlay's layers in sync with it.
 */
export class DeckOverlayController {
  private readonly _streamStatus = signal<StreamStatus>('standby');
  private readonly _summary = signal<EventSummary>(EMPTY_SUMMARY);
  readonly streamStatus = this._streamStatus.asReadonly();
  readonly summary = this._summary.asReadonly();
  private readonly _failure = signal<StreamFailure | null>(null);
  readonly failure = this._failure.asReadonly();
  private readonly _totalSegments = signal(0);
  /** How much of the answer has arrived (0 to 1), or null while the size isn't known yet. */
  readonly progress = computed(() => {
    const total = this._totalSegments();
    return total > 0 ? Math.min(1, this._summary().numberOfEvents / total) : null;
  });

  private readonly store = new TrackStore();
  private readonly worker = new Worker(new URL('./track-stream.worker', import.meta.url));
  private overlay?: MapboxOverlay;
  private layers: Layer[] = [];
  private overrides: LayerOverrides = { path: {}, point: {}, aggregation: {} };
  private tooltipEnabled = true;
  private pinned: Pinned | null = null;
  private endMarkers = true;
  private mortality: ReadonlyMap<string, Mortality> = new Map();
  private markers: Marker[] = [];
  private origins: ReadonlyMap<string, Origin> = new Map();
  /** Called with what a click pinned, or null when the pin is dropped. */
  onPin: (pinned: Pinned | null) => void = () => undefined;
  private hidden: ReadonlySet<string> = new Set();
  private window: TimeWindow | null = null;
  private playback: PlaybackFrame | null = null;
  /** The animal to bring forward: the others are drawn faintly. Null draws everyone alike. */
  private focus: string | null = null;
  /** The animal the camera keeps in view while the clock runs. */
  private following: string | null = null;
  /** Called when the user takes the camera back from the animal being followed. */
  onFollowEnded: () => void = () => undefined;
  /** How much detail the dots are drawn with at the map's current zoom. */
  private lod = 0;
  private readonly onZoom = (): void => {
    const lod = lodCeiling(this.map.getZoom());
    if (lod === this.lod) return;
    this.lod = lod;
    if (this.layerType === LayerType.Scatterplot || this.layerType === LayerType.Path || this.layerType === LayerType.Trips) this.scheduleRender(false);
  };
  /** A drag, a turn or the wheel means the user wants the camera back. Moves made by this class carry no original event. */
  private readonly onUserMove = (event?: { originalEvent?: unknown }): void => {
    if (this.following !== null && (event === undefined || event.originalEvent !== undefined)) {
      this.following = null;
      this.onFollowEnded();
    }
  };
  private pendingSummary: ReturnType<typeof setTimeout> | undefined;
  private pendingRender: ReturnType<typeof setTimeout> | number | undefined;
  private colorMode: ColorBy = 'individual';
  private colorOf: ColorOf = colorsFor;

  constructor(
    private readonly map: mapboxgl.Map,
    private layerType: LayerType,
  ) {
    this.lod = lodCeiling(map.getZoom());
    map.on('zoom', this.onZoom);
    map.on('dragstart', this.onUserMove);
    map.on('rotatestart', this.onUserMove);
    map.on('wheel', this.onUserMove);
    this.worker.onmessage = ({ data }: MessageEvent<WorkerResponse>) => {
      switch (data.type) {
        case 'TrackChunk':
          this.store.add(data);
          this._totalSegments.set(data.totalSegments);
          this.queueSummary();
          // The aggregation layers add just the rows of the newest chunk, so they can't skip one. Track layers
          // are rebuilt from every chunk, and building them once per frame is as good as once per chunk.
          if (isAggregationLayer(this.layerType)) this.render();
          else this.scheduleRender(false);
          break;
        case 'StreamEnded':
          this.flushSummary();
          this._streamStatus.set('standby');
          this.render(); // The markers wait for the whole track.
          break;
        case 'StreamError':
          this._failure.set({ reason: data.reason, detail: data.detail });
          this._streamStatus.set('error');
          break;
      }
    };
  }

  /** Clears whatever is shown and streams the events for a new request. */
  loadData(request: TrackRequest): void {
    this.reset();
    this._failure.set(null);
    this._streamStatus.set('streaming');
    this.overlay = this.createOverlay();
    this.map.addControl(this.overlay);

    const message: WorkerRequest = {
      type: 'Stream',
      request,
      accessToken: localStorage.getItem('WildlifeTrackerToken') ?? undefined,
    };
    this.worker.postMessage(message);
  }

  /** The box around the events on the map, or null when there are none. */
  dataBounds(only?: string): [[number, number], [number, number]] | null {
    if (only === undefined) return this.store.bounds(this.hidden, this.window);
    return this.store.bounds(new Set([...this.store.individuals].filter(individual => individual !== only)), this.window);
  }

  /**
   * Only what happened inside the window is drawn, by every layer; null shows everything. The track layers filter on
   * the GPU, so dragging the window is cheap. The aggregation layers have to be fed a filtered list, so those wait a moment
   * between changes.
   */
  setTimeWindow(window: TimeWindow | null): void {
    this.window = window;
    this.scheduleRender(isAggregationLayer(this.layerType));
  }

  /** Draws once for any number of calls in the next frame (or in 100 ms, for layers that are costly to rebuild). */
  private scheduleRender(slow: boolean): void {
    if (this.pendingRender !== undefined) return;
    const run = () => {
      this.pendingRender = undefined;
      this.render();
    };
    this.pendingRender = slow ? setTimeout(run, 100) : requestAnimationFrame(run);
  }

  /**
   * Moves the playback clock (the trips layer only; other layers ignore it). A change of trail length or the first
   * frame builds the layers; the frames after that only move the clock on the layers that are there.
   */
  setPlayback(frame: PlaybackFrame | null): void {
    const before = this.playback;
    this.playback = frame;
    // The heat layers show the stretch of time just before the clock. They are costly to rebuild, so they follow it a few times a second.
    if (isAggregationLayer(this.layerType)) {
      if (frame !== null || before !== null) this.scheduleRender(true);
      return;
    }
    if (this.layerType !== LayerType.Trips) return;
    if (frame === null || before === null || before.trailMs !== frame.trailMs) this.render();
    else this.moveClock(frame);
  }

  private moveClock(frame: PlaybackFrame): void {
    const origin = this.store.extent?.start;
    if (origin === undefined || !this.layers.some(isTripsLayer)) return this.render();

    this.follow(frame.time);
    const currentTime = toTripUnits(frame.time, origin);
    this.layers = this.layers.map(layer => {
      if (isTripsLayer(layer)) return layer.clone({ currentTime } as object);
      if (layer.id === HEADS_ID) return createHeads(this.store.headsAt(frame.time, this.hidden), this.colorOf);
      return layer;
    });
    this.apply();
  }

  /** Brings one animal forward by drawing the others faintly (null puts everyone back). */
  setFocus(individual: string | null): void {
    if (individual === this.focus) return;
    this.focus = individual;
    this.apply();
  }

  /** Keeps the camera on an animal while the clock runs (trips layer), or lets go with null. */
  setFollow(individual: string | null): void {
    this.following = individual;
    if (individual !== null && this.playback !== null) this.follow(this.playback.time);
  }

  /** Moves the camera to where the followed animal is at a moment. */
  private follow(time: number): void {
    if (this.following === null) return;
    const head = this.store.headsAt(time).find(candidate => candidate.individual === this.following);
    if (head) this.map.jumpTo({ center: head.position });
  }

  private movementCache: { chunks: number; hidden: ReadonlySet<string>; intervals: Interval[] } | null = null;

  /** When any animal that is shown is moving; the same array until the data or what is hidden changes. */
  movementIntervals(): Interval[] {
    const chunks = this.store.chunks.length;
    if (this.movementCache?.chunks !== chunks || this.movementCache.hidden !== this.hidden) {
      this.movementCache = { chunks, hidden: this.hidden, intervals: this.store.movementIntervals(this.hidden) };
    }
    return this.movementCache.intervals;
  }

  /** Distance, speed and a picture of how far the animal moved over time, for the animal's card. */
  animalStats(individual: string): AnimalStats | null {
    return this.store.stats(individual, this.window);
  }

  /** How the tracks are colored. `colorOf` gives each animal its color; the segment modes color every segment instead. */
  setColoring(mode: ColorBy, colorOf: ColorOf): void {
    this.colorMode = mode;
    this.colorOf = colorOf;
    this.render();
  }

  changeLayer(layerType: LayerType): void {
    if (this.layerType === layerType) return;
    this.layerType = layerType;
    if (layerType !== LayerType.Trips && this.following !== null) {
      this.following = null;
      this.onFollowEnded();
    }
    // Columns are meant to be seen from the side.
    if (layerType === LayerType.Hexagon && this.map.getPitch() < 20) this.map.easeTo({ pitch: 50, duration: 600 });
    this.render();
  }

  /** Switches animals off (or back on): their tracks stay loaded but aren't drawn. */
  setHiddenIndividuals(hidden: ReadonlySet<string>): void {
    this.hidden = hidden;
    this.render();
  }

  /** Applies an edit from the visualization panel to the layers shown now and to any created later. */
  applyControlChange(change: ControlChange): void {
    if (change.field === 'toggleTooltip') {
      this.tooltipEnabled = change.value as boolean;
      return;
    }
    this.overrides[change.category][change.field] = change.value;
    if (layerCategory(this.layerType) !== change.category) return;
    this.layers = this.layers.map(layer => layer.clone({ [change.field]: change.value }));
    this.apply();
  }

  destroy(): void {
    clearTimeout(this.pendingRender as number);
    cancelAnimationFrame(this.pendingRender as number);
    clearTimeout(this.pendingSummary);
    this.map.off('zoom', this.onZoom);
    this.map.off('dragstart', this.onUserMove);
    this.map.off('rotatestart', this.onUserMove);
    this.map.off('wheel', this.onUserMove);
    this.reset();
    this.worker.terminate();
  }

  private render(): void {
    const colors: LayerColors = {
      mode: this.colorMode,
      of: this.colorOf,
      segments: index => (isPerSegment(this.colorMode) ? this.store.segmentColors(index, this.colorMode as Parameters<TrackStore['segmentColors']>[1]) : undefined),
    };
    this.layers = this.store.isEmpty ? [] : createLayers(this.layerType, { chunks: this.store.chunks, points: this.store.points, lastAddedRows: this.store.lastAddedRows, hidden: this.hidden, colors, window: this.renderWindow(), lod: this.lod, hexagonRadius: this.layerType === LayerType.Hexagon ? this.hexagonRadius() : undefined, playback: this.tripsPlayback() }, this.overrides);
    this.markers = this.endMarkers && this._streamStatus() !== 'streaming' && !isAggregationLayer(this.layerType) && !this.store.isEmpty
      ? computeMarkers(this.store.points, this.hidden, this.window, this.mortality, this.origins)
      : [];
    this.apply();
  }

  /** A hexagon about a sixtieth of the way across the events, so a continent-wide study and a single valley both come out with a readable number of bins. */
  private hexagonRadius(): number | undefined {
    const bounds = this.store.bounds();
    if (bounds === null) return undefined;
    const [[west, south], [east, north]] = bounds;
    const latitude = ((south + north) / 2) * (Math.PI / 180);
    const width = (east - west) * 111_320 * Math.cos(latitude);
    const height = (north - south) * 110_540;
    return Math.min(200_000, Math.max(500, Math.round(Math.hypot(width, height) / 60 / 500) * 500));
  }

  /** What the layers are limited to: the user's window, and for the heat layers during playback, only the moments just before the clock. */
  private renderWindow(): TimeWindow | null {
    if (isAggregationLayer(this.layerType) && this.playback !== null) {
      return slidingWindow(this.playback.time, this.playback.trailMs, this.window) ?? [Infinity, Infinity];
    }
    return this.window;
  }

  /** Puts the layers on the map, with the markers and the ring around the pinned segment on top. */
  private apply(): void {
    const layers = [...this.dimmed(), ...createMarkerLayers(this.visibleMarkers(), this.colorOf)];
    if (this.pinned !== null) layers.push(createPinLayer(this.pinned));
    this.overlay?.setProps({ layers });
  }

  /** The layers, with those of every animal but the focused one drawn faintly. */
  private dimmed(): Layer[] {
    const focus = this.focus;
    if (focus === null) return this.layers;
    return this.layers.map(layer => {
      const match = /^(?:ArcLayer|LineLayer|PathLayer|ScatterplotLayer|TripsLayer|ghost)-(\d+)$/.exec(layer.id);
      const chunk = match ? this.store.chunks[Number(match[1])] : undefined;
      return chunk && chunk.individualLocalIdentifier !== focus ? layer.clone({ opacity: 0.08 }) : layer;
    });
  }

  /** While playing, a marker appears when the clock reaches it. */
  private visibleMarkers(): Marker[] {
    if (this.layerType !== LayerType.Trips || this.playback === null) return this.markers;
    const now = this.playback.time;
    return this.markers.filter(marker => marker.timestamp <= now);
  }

  setEndMarkers(on: boolean): void {
    if (on === this.endMarkers) return;
    this.endMarkers = on;
    this.render();
  }

  /** When each animal died, so a cross can mark the place. */
  setMortality(mortality: ReadonlyMap<string, Mortality>): void {
    this.mortality = mortality;
    this.render();
  }

  /** Where animals were born and tagged, for the markers that stand for those places. */
  setOrigins(origins: ReadonlyMap<string, Origin>): void {
    this.origins = origins;
    this.render();
  }

  /** Shows (or removes) the rings around what the card describes. */
  setPin(pinned: Pinned | null): void {
    if (pinned === this.pinned) return;
    this.pinned = pinned;
    this.apply();
  }

  /** The summary feeds the legend and the timeline, so while chunks stream in it is published a few times a second, not per chunk. */
  private queueSummary(): void {
    if (this.pendingSummary === undefined) this.pendingSummary = setTimeout(() => this.flushSummary(), 150);
  }

  private flushSummary(): void {
    clearTimeout(this.pendingSummary);
    this.pendingSummary = undefined;
    this.publishSummary();
  }

  private tripsPlayback(): TripsPlayback | undefined {
    const origin = this.store.extent?.start;
    if (this.layerType !== LayerType.Trips || this.playback === null || origin === undefined) return undefined;
    return {
      time: toTripUnits(this.playback.time, origin),
      trail: this.playback.trailMs / TRIP_UNIT_MS,
      times: index => this.store.tripTimes(index, origin),
      heads: this.store.headsAt(this.playback.time, this.hidden),
    };
  }

  private publishSummary(): void {
    this._summary.set({
      numberOfEvents: this.store.eventCount,
      numberOfIndividuals: this.store.individuals.size,
      currentIndividuals: new Set(this.store.individuals),
      timeExtent: this.store.extent,
      spans: new Map(this.store.spans),
      hasAltitude: this.store.hasAltitude,
      hasDeviceSpeed: this.store.hasDeviceSpeed,
    });
  }

  private reset(): void {
    this.worker.postMessage({ type: 'Cleanup' } satisfies WorkerRequest);
    clearTimeout(this.pendingSummary);
    this.pendingSummary = undefined;
    this.store.clear();
    this.pinned = null;
    this.onPin(null);
    this._totalSegments.set(0);
    this.layers = [];
    clearIndividualColors();
    this._summary.set(EMPTY_SUMMARY);
    if (this.overlay) {
      this.map.removeControl(this.overlay);
      this.overlay = undefined;
    }
  }

  /** The events that are shown (not hidden, inside the time window), for export. */
  exportEvents(): ExportEvent[] {
    return this.store.exportEvents(this.hidden, this.window);
  }

  /** Draws the deck.gl canvas onto `target` and returns whether it could. Must be called in the same task as the redraw. */
  drawOnto(target: CanvasRenderingContext2D): boolean {
    // `_deck` is not public API, so a change in the library degrades to a map-only image rather than an error.
    const deck = (this.overlay as unknown as { _deck?: { redraw?: (reason: string) => void; getCanvas?: () => HTMLCanvasElement | null } })._deck;
    const canvas = deck?.getCanvas?.();
    if (!deck || !canvas) return false;
    deck.redraw?.('screenshot');
    target.drawImage(canvas, 0, 0, target.canvas.width, target.canvas.height);
    return true;
  }

  private createOverlay(): MapboxOverlay {
    return new MapboxOverlay({
      interleaved: false, // Interleaved mode is buggy as of now.
      onClick: info => this.onPin(pinFor(info, this.store)),
      getTooltip: info => (this.tooltipEnabled ? renderTooltip(info, this.store) : null),
      _typedArrayManagerProps: { overAlloc: 1, poolSize: 0 },
    });
  }
}
