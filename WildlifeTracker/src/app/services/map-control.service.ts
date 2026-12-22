import { Injectable, inject, signal } from '@angular/core';
import { HintService } from './hint.service';
import { LayoutStateService } from './layout-state.service';
import type mapboxgl from 'mapbox-gl';
import type { AnimalStats } from '../deck-gl/animal-stats';
import type { Interval } from '../shell/movement';
import type { ExportEvent } from '../studies/track-export';

/** What the export needs from the deck.gl side. */
export interface ExportSource {
  events: () => ExportEvent[];
  drawDeck: (context: CanvasRenderingContext2D) => boolean;
}

type Bounds = [[number, number], [number, number]];

/** What the on-screen map controls (zoom, compass, fit) need from the map, without owning it. */
@Injectable({ providedIn: 'root' })
export class MapControlService {
  private readonly layout = inject(LayoutStateService);
  private readonly hints = inject(HintService);
  private map: mapboxgl.Map | null = null;
  private dataBounds: (only?: string) => Bounds | null = () => null;
  private stats: (individual: string) => AnimalStats | null = () => null;
  private movementOf: () => readonly Interval[] = () => [];
  private exportSource: ExportSource = { events: () => [], drawDeck: () => false };

  private readonly _bearing = signal(0);
  private readonly _pitch = signal(0);
  readonly bearing = this._bearing.asReadonly();
  readonly pitch = this._pitch.asReadonly();

  /** Called by the map component once the map exists. */
  attach(map: mapboxgl.Map, dataBounds: (only?: string) => Bounds | null, stats: (individual: string) => AnimalStats | null = () => null, movement: () => readonly Interval[] = () => [], exportSource?: ExportSource): void {
    this.map = map;
    this.dataBounds = dataBounds;
    this.stats = stats;
    this.movementOf = movement;
    if (exportSource) this.exportSource = exportSource;
    const sync = () => {
      this._bearing.set(map.getBearing());
      this._pitch.set(map.getPitch());
    };
    map.on('rotate', sync);
    map.on('pitch', sync);
    sync();
  }

  detach(): void {
    this.map = null;
  }

  zoomIn(): void {
    this.map?.zoomIn();
  }

  zoomOut(): void {
    this.map?.zoomOut();
  }

  resetNorth(): void {
    this.map?.easeTo({ bearing: 0, pitch: 0 });
  }

  /** Frames the events on the map, or the whole world when there are none. */
  fit(): void {
    const bounds = this.dataBounds();
    if (bounds) this.map?.fitBounds(bounds, { padding: this.padding(), maxZoom: 12 });
    else this.map?.easeTo({ center: [0, 20], zoom: 1.5, bearing: 0, pitch: 0 });
  }

  /** What the animal's card shows: distance, speed and a chart, within the time window. */
  statsFor(individual: string): AnimalStats | null {
    return this.stats(individual);
  }

  /** When any animal that is shown is moving, for skipping the quiet stretches of playback. */
  movement(): readonly Interval[] {
    return this.movementOf();
  }

  /** The events on show, for the CSV and GeoJSON downloads. */
  exportEvents(): ExportEvent[] {
    return this.exportSource.events();
  }

  /**
   * The map as a PNG: the base map with the tracks drawn over it. Both canvases only hold their picture right after they
   * were drawn, so each is copied in the same task as a fresh render. Resolves to null when the browser refuses (a
   * tainted canvas) or the map is not there.
   */
  async snapshot(): Promise<Blob | null> {
    const map = this.map;
    if (!map) return null;
    const base = map.getCanvas();
    const out = document.createElement('canvas');
    out.width = base.width;
    out.height = base.height;
    const context = out.getContext('2d');
    if (!context) return null;
    try {
      await new Promise<void>(resolve => {
        map.once('render', () => {
          context.drawImage(base, 0, 0);
          this.exportSource.drawDeck(context);
          resolve();
        });
        map.triggerRepaint();
      });
      return await new Promise<Blob | null>(resolve => out.toBlob(resolve, 'image/png'));
    } catch {
      return null;
    }
  }

  /** Frames one animal's events. */
  fitAnimal(individual: string): void {
    const bounds = this.dataBounds(individual);
    if (bounds) this.map?.fitBounds(bounds, { padding: this.padding(), maxZoom: 14 });
  }

  /** Keeps the events clear of the panels that cover the map: beside them on a wide screen, above the sheet on a phone. */
  private padding(): mapboxgl.PaddingOptions {
    const panels = this.layout.visiblePanels().length;
    const margin = 60;
    if (this.layout.isMobile()) {
      // A hint across the top of the screen would hide the edge of the tracks.
      const top = margin + (this.hints.current() ? 90 : 0);
      return { top, right: margin, left: margin, bottom: margin + (panels > 0 ? window.innerHeight * this.layout.sheetFraction() + 100 : 0) };
    }
    // The rail is about 70px wide and each panel 350px with its gap.
    return { top: margin, right: margin + 50, bottom: margin, left: margin + 70 + (panels > 0 ? 350 : 0) };
  }
}
