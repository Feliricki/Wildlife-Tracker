import mapboxgl, { GeoJSONSource } from "mapbox-gl";

// The clustered points that mark each study on the map.
export function emptyFeatureCollection(): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: []
  };
}

// ISSUE:The visibility of the symbol layer will sometimes be false.
export function setSourceLayers(
  map: mapboxgl.Map,
  collection: GeoJSON.FeatureCollection,
  source: string = "studies",
  setSourceData: boolean = true,
  outline: string = '#ffffff'): void {

  const prevSource = map.getSource(source) as GeoJSONSource;
  if (prevSource) {
    prevSource.setData(setSourceData ? collection : emptyFeatureCollection());
    return;
  }

  map.addSource(source, {
    type: "geojson",
    data: setSourceData ? collection : emptyFeatureCollection(),
    cluster: true,
    clusterMinPoints: 2, // Default is 2
    clusterMaxZoom: 10,
    clusterRadius: 50,
  });

  map.addLayer({
    id: "clusters",
    type: "circle",
    source: source,
    filter: ['has', 'point_count'],
    paint: {
      'circle-color': [
        'step',
        ['get', 'point_count'],
        '#fdda24', // Plasma (toned-down): Golden Amber for low density
        50,
        '#cd4a7e', // Plasma: Vivid magenta/red for medium density
        100,
        '#7201a8'  // Plasma: Deep purple for high density
      ],
      'circle-radius': [
        'step',
        ['get', 'point_count'],
        20,
        50,
        30,
        100,
        40
      ],
      'circle-stroke-width': [
        'case',
        ['boolean', ['feature-state', 'hover'], false],
        2,
        0
      ],
      'circle-stroke-color': outline,
      // Styles with lighting (the dark ones) would otherwise dim these to near black.
      'circle-emissive-strength': 1
    }
  });

  map.addLayer({
    id: "cluster-count",
    type: "symbol",
    source: source,
    filter: ['has', "point_count"],
    layout: {
      'text-field': ['get', 'point_count_abbreviated'],
      'text-font': ['DIN Offc Pro Medium', 'Arial Unicode MS Bold'],
      'text-size': 14,
    },
    paint: {
      'text-color': [
        'step',
        ['get', 'point_count'],
        '#000000', // Black text for yellow clusters
        50,
        '#ffffff', // White text for magenta and purple clusters
        100,
        '#ffffff'
      ],
      'text-emissive-strength': 1
    }
  });

  map.addLayer({
    id: "unclustered-point",
    type: "circle",
    source: source,
    filter: ["!", ["has", "point_count"]],
    paint: {
      'circle-color': '#e0613a', // Warm orange: readable on both the dark and the light basemaps
      'circle-radius': 8,
      'circle-stroke-width': 2,
      'circle-stroke-color': outline,
      'circle-emissive-strength': 1
    },
  });
}

/** The outline of the markers: white on the dark map, dark on the light one, so they stand out on both. */
export function setMarkerOutline(map: mapboxgl.Map, color: string): void {
  for (const layer of ['clusters', 'unclustered-point']) {
    if (map.getLayer(layer)) map.setPaintProperty(layer, 'circle-stroke-color', color);
  }
}
