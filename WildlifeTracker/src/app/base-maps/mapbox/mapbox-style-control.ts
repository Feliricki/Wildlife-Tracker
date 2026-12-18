import { NgElement, WithProperties } from "@angular/elements";
import mapboxgl, { IControl } from "mapbox-gl";
import { MapboxStyleControlsComponent } from "./style-controls/mapbox-style-controls.component";

// The map control that hosts MapboxStyleControlsComponent (terrain, labels and the basemap style).
export class MapboxStyleControl implements IControl {
  _container?: NgElement & WithProperties<MapboxStyleControlsComponent>;
  _map?: mapboxgl.Map;

  constructor(
    public collection: GeoJSON.FeatureCollection<GeoJSON.Point>
  ) {
  }

  onAdd(map: mapboxgl.Map): HTMLElement {
    const container = document.createElement('mapbox-style-controls-el') as NgElement & WithProperties<MapboxStyleControlsComponent>;
    container.map = map;
    container.collection = this.collection;

    this._container = container;
    this._map = map;

    return this._container;
  }

  onRemove(): void {
    if (!this._container) return;

    this._container.parentNode?.removeChild(this._container);
    this._map = undefined;
  }

  setStudiesVisibility(visibility: boolean): void {
    if (this._container) {
      this._container.studiesVisible = visibility;
    }
  }
}
