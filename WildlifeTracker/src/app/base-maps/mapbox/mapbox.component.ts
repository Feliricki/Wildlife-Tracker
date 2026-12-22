import { ChangeDetectionStrategy, Component, DestroyRef, Injector, OnInit, effect, inject, signal, untracked } from '@angular/core';
import { LoadFailure, describeLoadError } from '../../shared/load-errors';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { toast } from '@spartan-ng/brain/sonner';
import { HlmSpinner } from '@spartan-ng/helm/spinner';
import { NgElement, WithProperties } from '@angular/elements';
import mapboxgl, { GeoJSONSource, MapboxGeoJSONFeature } from 'mapbox-gl';
import { DeckOverlayController } from '../../deck-gl/deck-overlay.controller';
import { MapControlService } from '../../services/map-control.service';
import { PlaybackService } from '../../services/playback.service';
import { LayoutStateService } from '../../services/layout-state.service';
import { MapStateService } from '../../services/map-state.service';
import { MapStyleService } from '../../services/map-style.service';
import { OverlayStateService } from '../../services/overlay-state.service';
import type { Mortality, Origin } from '../../deck-gl/markers';
import { requestKey, TrackRequest } from '../../studies/track-request';
import { StudyDTO } from '../../studies/study';
import { StudyService } from '../../studies/study.service';
import { InfoWindowComponent } from '../info-window/info-window.component';
import { describeFailure, describeNoEvents } from '../../deck-gl/stream-messages';
import { setMarkerOutline, setSourceLayers } from './study-layers';
import { ThemeService } from '../../services/theme.service';
import { makeColorResolver } from '../../deck-gl/color-by';

type LoadState = 'initial' | 'loading' | 'loaded' | 'error';
type StudyFeature = MapboxGeoJSONFeature & GeoJSON.Feature<GeoJSON.Point, StudyDTO>;

// A public (pk.) token: Mapbox meant these to ship in client code.
const MAPBOX_TOKEN = 'pk.eyJ1IjoiZmVsaXJpY2tpIiwiYSI6ImNsdGRkMWppMDA1ODUyanBmNWczZnp1c20ifQ.efFPdWGtuf6qkLsCo9KlqQ';
const DEM_SOURCE = 'mapbox-dem';
const STUDIES_SOURCE = 'studies';

@Component({
  selector: 'app-mapbox',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HlmSpinner],
  templateUrl: './mapbox.component.html',
})
export class MapboxComponent implements OnInit {
  private readonly mapState = inject(MapStateService);
  private readonly layout = inject(LayoutStateService);
  private readonly theme = inject(ThemeService);
  private readonly overlayState = inject(OverlayStateService);
  private readonly studyService = inject(StudyService);
  private readonly mapStyle = inject(MapStyleService);
  private readonly mapControls = inject(MapControlService);
  private readonly playback = inject(PlaybackService);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);

  readonly loadState = signal<LoadState>('initial');
  /** Why the map itself could not be shown. */
  readonly mapFailure = signal('The map could not be loaded.');
  /** The map works but the study markers did not arrive. */
  readonly markersFailure = signal<LoadFailure | null>(null);

  private map?: mapboxgl.Map;
  private deck?: DeckOverlayController;
  /** Frame the events when the first batch arrives and again when the last does, unless the user moves the map first. */
  private lastRequest: TrackRequest | null = null;
  private autoFit: 'first' | 'end' | null = null;
  private currentStyle?: string;
  private studyCollection?: GeoJSON.FeatureCollection<GeoJSON.Point, StudyDTO>;
  private studiesById = new Map<bigint, StudyDTO>();
  private hoveredClusterId: number | string | null = null;

  constructor() {
    effect(() => {
      const studyId = this.mapState.focusedStudyId();
      if (studyId) untracked(() => this.panToStudy(studyId));
    });

    effect(() => {
      const outline = this.markerOutline();
      untracked(() => {
        if (this.map) setMarkerOutline(this.map, outline);
      });
    });

    effect(() => {
      const visible = this.mapState.pointsVisible();
      untracked(() => this.setStudiesVisible(visible));
    });

    // A different basemap, or labels or terrain that are part of the style itself.
    effect(() => {
      const url = this.mapStyle.styleUrl();
      untracked(() => this.changeStyle(url));
    });

    // Terrain of the basemaps that don't have it built in.
    effect(() => {
      const terrain = this.mapStyle.terrain();
      untracked(() => {
        if (this.map && !this.mapStyle.bakedIn()) this.applyTerrain(this.map, terrain);
      });
    });

    effect(() => {
      const layer = this.overlayState.currentLayer();
      untracked(() => this.deck?.changeLayer(layer));
    });

    this.overlayState.controlChange$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(change => this.deck?.applyControlChange(change));

    this.overlayState.eventRequest$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(request => this.loadEvents(request));

    this.destroyRef.onDestroy(() => {
      this.mapControls.detach();
      this.deck?.destroy();
      this.map?.remove();
    });
  }

  ngOnInit(): void {
    this.initializeMap();
  }

  initializeMap(): void {
    if (this.map) return;

    if (!mapboxgl.supported()) {
      this.mapFailure.set('This browser cannot draw the map: WebGL is off or not supported. Turn on hardware acceleration, or try a recent Chrome, Firefox, Safari or Edge.');
      this.loadState.set('error');
      return;
    }

    this.loadState.set('loading');
    mapboxgl.accessToken = MAPBOX_TOKEN;

    this.currentStyle = this.mapStyle.styleUrl();
    // Mercator on purpose: Mapbox GL v3 otherwise follows the style (or its cache), which can be the globe.
    const map = new mapboxgl.Map({ container: 'map', style: this.currentStyle, center: [0, 0], projection: 'mercator', logoPosition: 'bottom-right' });
    map.addControl(new mapboxgl.ScaleControl(), 'bottom-right');
    map.on('load', () => this.onMapLoaded(map));
    // Before the first load, an error means the map will not appear (a bad token, no network). Afterwards a single failed tile is not worth a message.
    map.on('error', event => {
      if (map.loaded() || this.loadState() === 'loaded') return;
      const status = (event.error as { status?: number } | undefined)?.status;
      this.mapFailure.set(status === 401 || status === 403
        ? 'The map could not be loaded: the map service refused the request. The access token may have expired.'
        : 'The map could not be loaded. Check your connection, then reload the page.');
      this.loadState.set('error');
    });
    // A move the user made (it carries the original mouse or touch event) ends the automatic framing.
    for (const type of ['dragstart', 'zoomstart', 'rotatestart', 'pitchstart'] as const) {
      map.on(type, event => {
        if ((event as { originalEvent?: unknown }).originalEvent) this.autoFit = null;
      });
    }
    // A new style starts without our sources and layers, so put them back.
    map.on('style.load', () => this.restoreAfterStyleChange(map));
    this.map = map;
    this.mapControls.attach(map, only => this.deck?.dataBounds(only) ?? null, individual => this.deck?.animalStats(individual) ?? null, () => this.deck?.movementIntervals() ?? [], { events: () => this.deck?.exportEvents() ?? [], drawDeck: context => this.deck?.drawOnto(context) ?? false });
  }

  private onMapLoaded(map: mapboxgl.Map): void {
    this.loadState.set('loaded');
    this.mapState.setMapLoaded(true);

    this.loadStudyMarkers(map);
  }

  /** The tracks can be drawn without the study markers, so a failure here leaves the map in place and offers a retry. */
  protected loadStudyMarkers(map: mapboxgl.Map | undefined = this.map): void {
    if (!map) return;
    this.markersFailure.set(null);
    this.studyService.getAllStudiesGeoJSON<StudyDTO>()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: collection => {
          this.showStudies(map, collection);
          if (!this.deck) this.initializeDeckOverlay(map);
        },
        error: error => {
          this.markersFailure.set(describeLoadError(error, 'The study markers'));
          // Without the overlay, no animals could be shown either, so it is made even though the markers failed.
          if (!this.deck) this.initializeDeckOverlay(map);
        },
      });
  }

  protected reloadPage(): void {
    location.reload();
  }

  private showStudies(map: mapboxgl.Map, collection: GeoJSON.FeatureCollection<GeoJSON.Point, StudyDTO>): void {
    this.studyCollection = collection;
    this.studiesById = spreadOverlappingStudies(collection);
    this.mapState.setStudies(this.studiesById);
    this.mapState.setCatalog(this.studiesById);

    setSourceLayers(map, collection, STUDIES_SOURCE, this.mapState.pointsVisible(), this.markerOutline());
    this.registerStudyInteractions(map);
  }

  private registerStudyInteractions(map: mapboxgl.Map): void {
    map.on('click', 'clusters', e => {
      const [cluster] = map.queryRenderedFeatures(e.point, { layers: ['clusters'] }) as Array<MapboxGeoJSONFeature & GeoJSON.Feature<GeoJSON.Point>>;
      const source = map.getSource(STUDIES_SOURCE) as GeoJSONSource;

      source.getClusterExpansionZoom(cluster.properties!['cluster_id'] as number, (err, zoom) => {
        if (err) return;
        map.easeTo({ center: cluster.geometry.coordinates as [number, number], zoom: zoom ?? undefined });
      });
    });

    map.on('click', 'unclustered-point', e => {
      const [feature] = e.features as StudyFeature[];
      // On a phone the sheet would cover the map and the popup, so only wide screens show the study in the list.
      if (!this.layout.isMobile()) {
        this.mapState.revealStudy(feature.properties);
        this.layout.open('studies');
        // The panels cover the left of the map, so move the marker (and its popup) into the part that is left.
        map.easeTo({ center: feature.geometry.coordinates as [number, number], offset: [this.layout.visiblePanels().length > 0 ? 175 : 0, 0] });
      }
      new mapboxgl.Popup({ className: 'study-popup', closeButton: false, maxWidth: '320px', offset: 12 })
        .setLngLat(feature.geometry.coordinates as [number, number])
        .setDOMContent(this.createPopupContent(feature.properties))
        .addTo(map);
    });

    map.on('mouseenter', 'clusters', e => {
      map.getCanvas().style.cursor = 'pointer';
      this.setClusterHover(map, false);
      this.hoveredClusterId = e.features?.[0]?.id ?? null;
      this.setClusterHover(map, true);
    });
    map.on('mouseleave', 'clusters', () => {
      map.getCanvas().style.cursor = '';
      this.setClusterHover(map, false);
      this.hoveredClusterId = null;
    });

    map.on('mouseenter', 'unclustered-point', () => (map.getCanvas().style.cursor = 'pointer'));
    map.on('mouseleave', 'unclustered-point', () => (map.getCanvas().style.cursor = ''));
  }

  private setClusterHover(map: mapboxgl.Map, hover: boolean): void {
    if (this.hoveredClusterId === null) return;
    map.setFeatureState({ source: STUDIES_SOURCE, id: this.hoveredClusterId }, { hover });
  }

  private initializeDeckOverlay(map: mapboxgl.Map): void {
    const deck = new DeckOverlayController(map, this.overlayState.currentLayer());
    this.deck = deck;

    // Bring back the control values saved from the last visit.
    const saved = this.overlayState.controlValues();
    for (const category of Object.keys(saved) as (keyof typeof saved)[]) {
      for (const [field, value] of Object.entries(saved[category])) deck.applyControlChange({ category, field, value });
    }

    effect(() => {
      const summary = deck.summary();
      this.mapState.setEventSummary(summary.numberOfEvents > 0 ? summary : null);
      if (this.autoFit === 'first' && summary.numberOfEvents > 0) {
        this.autoFit = 'end';
        untracked(() => {
          // On a phone the sheet would hide the result, so it closes before the map is framed around the space that is left.
          if (this.layout.isMobile()) this.layout.close('animals');
          this.mapControls.fit();
        });
      }
    }, { injector: this.injector });

    effect(() => {
      deck.setHiddenIndividuals(this.mapState.hiddenIndividuals());
    }, { injector: this.injector });

    effect(() => {
      deck.setTimeWindow(this.mapState.timeWindow());
    }, { injector: this.injector });

    effect(() => {
      deck.setPlayback(this.playback.frame());
    }, { injector: this.injector });

    effect(() => {
      deck.setFocus(this.mapState.focused());
    }, { injector: this.injector });

    deck.onFollowEnded = () => this.mapState.setFollowed(null);
    effect(() => {
      deck.setFollow(this.mapState.followed());
    }, { injector: this.injector });

    effect(() => {
      deck.setEndMarkers(this.mapState.endMarkers());
    }, { injector: this.injector });

    effect(() => {
      const mortality = new Map<string, Mortality>();
      for (const [id, animal] of this.mapState.animalDetails()) {
        if (animal.mortalityMs !== undefined) mortality.set(id, { ms: animal.mortalityMs, type: animal.mortalityType, place: animal.mortalityPlace });
      }
      deck.setMortality(mortality);
    }, { injector: this.injector });

    effect(() => {
      const origins = new Map<string, Origin>();
      for (const [id, animal] of this.mapState.animalDetails()) {
        if (animal.birthPlace || animal.taggedAt) origins.set(id, { birth: animal.birthPlace, tagged: animal.taggedAt });
      }
      deck.setOrigins(origins);
    }, { injector: this.injector });

    // What the user clicked is described on a card; closing the card removes the rings from the map.
    deck.onPin = pinned => this.mapState.setPinned(pinned);
    effect(() => {
      deck.setPin(this.mapState.pinned());
    }, { injector: this.injector });

    effect(() => {
      const mode = this.overlayState.colorBy();
      const overrides = this.mapState.colorOverrides();
      deck.setColoring(mode, makeColorResolver(mode, this.mapState.animalDetails(), overrides, this.overlayState.uniformColor()));
    }, { injector: this.injector });

    effect(() => {
      this.mapState.setStreamProgress(deck.progress());
    }, { injector: this.injector });

    let firstRun = true;
    effect(() => {
      const status = deck.streamStatus();
      if (firstRun) {
        firstRun = false;
        return;
      }
      this.mapState.setStreamStatus(status);
      if (status !== 'streaming') {
        this.mapState.setStreamProgress(null);
        if (status === 'standby' && this.autoFit === 'end') untracked(() => this.mapControls.fit());
        this.autoFit = null;
      }
      if (status === 'error') {
        const message = describeFailure(untracked(() => deck.failure()) ?? { reason: 'server' });
        this.mapState.setStreamIssue({ kind: 'error', message });
        this.mapState.setShownRequestKey(null);
        untracked(() => toast.error(message));
      }
      if (status === 'standby') this.announceResult(deck.summary().numberOfIndividuals);
    }, { injector: this.injector });
  }

  private announceResult(numberOfIndividuals: number): void {
    if (numberOfIndividuals === 0) {
      const message = describeNoEvents(this.lastRequest);
      this.mapState.setStreamIssue({ kind: 'empty', message });
      untracked(() => toast.info(message));
      return;
    }
    // On a phone the sheet would hide the result, so it gets out of the way.
    if (this.layout.isMobile()) this.layout.close('animals');
    // The track style panel is offered, not opened: they would cover the map the user just asked to see.
    const message = `Events found for ${numberOfIndividuals} animal(s).`;
    untracked(() => toast.success(message, this.layout.isOpen('display')
      ? undefined
      : { action: { label: 'Track style', onClick: () => this.layout.open('display') } }));
  }

  private loadEvents(request: TrackRequest): void {
    if (!this.deck) {
      return;
    }
    // The same animals, sensor, profile and dates are already drawn (or on their way): nothing to fetch.
    const key = requestKey(request);
    if (key === this.mapState.shownRequestKey() && this.mapState.eventSummary() !== null) return;
    this.mapState.setShownRequestKey(key);
    this.autoFit = 'first';
    this.lastRequest = request;
    this.mapState.setStreamIssue(null);
    this.mapState.showAllIndividuals();
    this.mapState.clearColorOverrides();
    this.mapState.setTimeWindow(null);
    this.deck.loadData(request);
  }

  private setStudiesVisible(visible: boolean): void {
    const source = this.map?.getSource(STUDIES_SOURCE) as GeoJSONSource | undefined;
    if (!source || !this.studyCollection) return;

    source.setData(visible ? this.studyCollection : { type: 'FeatureCollection', features: [] });
  }

  private panToStudy(studyId: bigint): void {
    const study = this.studiesById.get(studyId);
    if (!this.map || !study) return;

    this.map.easeTo({ center: [study.mainLocationLon ?? 0, study.mainLocationLat ?? 0], zoom: 14 });
  }

  private changeStyle(url: string): void {
    if (!this.map || url === this.currentStyle) return;
    this.currentStyle = url;
    this.map.setStyle(url);
  }

  /** Runs for every style that loads: terrain for basemaps without it built in, and the study markers. */
  private restoreAfterStyleChange(map: mapboxgl.Map): void {
    if (!this.mapStyle.bakedIn()) this.applyTerrain(map, this.mapStyle.terrain());
    if (this.studyCollection) setSourceLayers(map, this.studyCollection, STUDIES_SOURCE, this.mapState.pointsVisible(), this.markerOutline());
  }

  private applyTerrain(map: mapboxgl.Map, enabled: boolean): void {
    if (!map.isStyleLoaded() && !map.getStyle()) return;
    if (!map.getSource(DEM_SOURCE)) {
      map.addSource(DEM_SOURCE, { type: 'raster-dem', url: 'mapbox://mapbox.mapbox-terrain-dem-v1' });
    }
    map.setTerrain(enabled ? { source: DEM_SOURCE, exaggeration: 1 } : null);
  }

  private markerOutline(): string {
    return this.theme.resolved() === 'dark' ? '#ffffff' : '#1a2226';
  }

  private createPopupContent(study: StudyDTO): Node {
    const element = document.createElement('info-window-el') as NgElement & WithProperties<InfoWindowComponent>;
    element.currentStudy = study;
    return element;
  }
}

/** Studies sharing a location would sit exactly on top of each other, so nudge each repeat sideways. */
function spreadOverlappingStudies(collection: GeoJSON.FeatureCollection<GeoJSON.Point, StudyDTO>): Map<bigint, StudyDTO> {
  const studies = new Map<bigint, StudyDTO>();
  const taken = new Set<string>();

  for (const feature of collection.features) {
    const study = feature.properties;
    if (study.mainLocationLon === undefined || study.mainLocationLat === undefined) continue;

    const keyOf = () => `${study.mainLocationLon},${study.mainLocationLat}`;
    while (taken.has(keyOf())) {
      study.mainLocationLon! += 0.002;
      feature.geometry.coordinates[0] += 0.002;
    }
    taken.add(keyOf());
    studies.set(study.id, study);
  }
  return studies;
}
