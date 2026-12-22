import { Injectable, inject, signal } from '@angular/core';
import { HintService } from './hint.service';
import { LayoutStateService } from './layout-state.service';
import type mapboxgl from 'mapbox-gl';
import type { AnimalStats } from '../deck-gl/animal-stats';

type Bounds = [[number, number], [number, number]];

/** What the on-screen map controls (zoom, compass, fit) need from the map, without owning it. */
@Injectable({ providedIn: 'root' })
export class MapControlService {
  private readonly layout = inject(LayoutStateService);
  private readonly hints = inject(HintService);
  private map: mapboxgl.Map | null = null;
  private dataBounds: (only?: string) => Bounds | null = () => null;
  private stats: (individual: string) => AnimalStats | null = () => null;

  private readonly _bearing = signal(0);
  private readonly _pitch = signal(0);
  readonly bearing = this._bearing.asReadonly();
  readonly pitch = this._pitch.asReadonly();

  /** Called by the map component once the map exists. */
  attach(map: mapboxgl.Map, dataBounds: (only?: string) => Bounds | null, stats: (individual: string) => AnimalStats | null = () => null): void {
    this.map = map;
    this.dataBounds = dataBounds;
    this.stats = stats;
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
