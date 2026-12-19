import { Injectable, signal } from '@angular/core';
import type mapboxgl from 'mapbox-gl';

type Bounds = [[number, number], [number, number]];

/** What the on-screen map controls (zoom, compass, fit) need from the map, without owning it. */
@Injectable({ providedIn: 'root' })
export class MapControlService {
  private map: mapboxgl.Map | null = null;
  private dataBounds: () => Bounds | null = () => null;

  private readonly _bearing = signal(0);
  private readonly _pitch = signal(0);
  readonly bearing = this._bearing.asReadonly();
  readonly pitch = this._pitch.asReadonly();

  /** Called by the map component once the map exists. */
  attach(map: mapboxgl.Map, dataBounds: () => Bounds | null): void {
    this.map = map;
    this.dataBounds = dataBounds;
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
    if (bounds) this.map?.fitBounds(bounds, { padding: 80, maxZoom: 12 });
    else this.map?.easeTo({ center: [0, 20], zoom: 1.5, bearing: 0, pitch: 0 });
  }
}
