import { ChangeDetectionStrategy, Component, Signal, computed, effect, inject, untracked } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatTabsModule } from '@angular/material/tabs';
import { catchError, map, of, startWith, switchMap } from 'rxjs';
import type { Color } from '@deck.gl/core';
import { ControlValue } from '../deck-gl/layer-control-change';
import { LayerCategory, layerCategory } from '../deck-gl/layer-type';
import { LoadState } from '../shared/load-state';
import { NonEmptyArray } from '../shared/non-empty-array';
import { MapStateService } from '../services/map-state.service';
import { OverlayStateService } from '../services/overlay-state.service';
import { LayoutStateService } from '../services/layout-state.service';
import { Animal } from '../studies/animal';
import { TrackRequest } from '../studies/track-request';
import { filterForLocationsSensors } from '../studies/location-sensors';
import { StudyService } from '../studies/study.service';
import { hexToRgba } from './color-utils';
import { IndividualSelectionFormComponent, TrackSelection, VisualizationControlsComponent } from './components';

/** Colors offered for the aggregation layers. */
const COLOR_RANGE_THEMES: Color[][] = [
  [[255, 255, 178], [254, 217, 118], [254, 178, 76], [253, 141, 60], [240, 59, 32], [189, 0, 38]],
  [[1, 152, 189], [73, 227, 206], [216, 254, 181], [254, 237, 177], [254, 173, 84], [209, 55, 78]],
  [[0, 25, 0, 25], [0, 85, 0, 85], [0, 127, 0, 127], [0, 170, 0, 170], [0, 190, 0, 190], [0, 255, 0, 255]],
];

/** The animals of the selected study, and how far loading them has got. */
interface AnimalList {
    state: LoadState;
    animals: readonly Animal[];
}

// One shared empty list, so that switching between states without animals doesn't look like a new list.
const NO_ANIMALS: readonly Animal[] = [];
const NO_STUDY: AnimalList = { state: 'idle', animals: NO_ANIMALS };

/** Right-hand panel: pick animals and request their events, then tune how they are drawn. */
@Component({
    selector: 'app-events-panel',
    imports: [
        MatTabsModule, MatCardModule, MatIconModule, MatButtonModule,
        IndividualSelectionFormComponent, VisualizationControlsComponent,
    ],
    templateUrl: './events-panel.component.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
    styleUrl: './events-panel.component.scss'
})
export class EventsPanelComponent {
    private readonly studyService = inject(StudyService);
    private readonly formBuilder = inject(FormBuilder);
    private readonly overlayState = inject(OverlayStateService);
    private readonly ui = inject(LayoutStateService);
    private readonly mapState = inject(MapStateService);

    readonly currentStudy = this.mapState.currentStudy;
    readonly eventSummary = this.mapState.eventSummary;
    readonly currentLayer = this.overlayState.currentLayer;
    readonly category: Signal<LayerCategory> = computed(() => layerCategory(this.currentLayer()));
    readonly isSmallScreen = this.ui.isSmallScreen;

    readonly colorRangeThemes = COLOR_RANGE_THEMES;

    // Sliders shown in the control panel. Each field is the name of a deck.gl layer prop.
    readonly pathForms = this.formBuilder.nonNullable.group({
        widthScale: 1,
        widthMinPixels: 0,
        opacity: 1,
    });

    readonly pointForms = this.formBuilder.nonNullable.group({
        getRadius: 1,
        opacity: 1,
        getFillColor: null as string | null,
        radiusMinPixels: 0,
    });

    readonly aggregationForms = this.formBuilder.nonNullable.group({
        radiusPixels: 60,
        radius: 1000,
        cellSizePixels: 50,
        intensity: 1,
        threshold: 0.05,
        coverage: 0.8,
        upperPercentile: 100,
        lowerPercentile: 0,
        gpuAggregation: true,
    });

    private readonly studyId = computed(() => this.currentStudy()?.id);

    // Whenever the selected study changes, load its animals.
    //
    // switchMap is what makes this safe: it maps each study id to a request and unsubscribes from the previous
    // request when a new id arrives. Clicking through studies quickly therefore never lets a slow answer for
    // an earlier study overwrite the list of the current one, and the cancelled requests are abandoned.
    private readonly animalList = toSignal(
        toObservable(this.studyId).pipe(
            switchMap(id => (id === undefined ? of(NO_STUDY) : this.loadAnimals(id))),
        ),
        { initialValue: NO_STUDY },
    );

    readonly animals = computed(() => this.animalList().animals);
    readonly loadState = computed(() => this.animalList().state);
    readonly sensors = computed(() => filterForLocationsSensors(this.currentStudy()?.sensorTypeIds));

    private isSubmitting = false;

    constructor() {
        // Choosing a study brings the panel into view.
        effect(() => {
            if (this.studyId() !== undefined) untracked(() => this.ui.openRightPanel());
        });
    }

    /** Emits "loading" at once, then the animals, or "error" if the request fails. */
    private loadAnimals(studyId: bigint) {
        return this.studyService.loadAnimals(studyId).pipe(
            map((animals): AnimalList => ({ state: 'loaded', animals })),
            catchError(() => of<AnimalList>({ state: 'error', animals: NO_ANIMALS })),
            startWith<AnimalList>({ state: 'loading', animals: NO_ANIMALS }),
        );
    }

    // Edits made in the control panel go to the map.
    pathControlChange(value: ControlValue, field: string): void {
        this.overlayState.applyControlChange({ category: 'path', field, value });
    }

    pointControlChange(value: number | string | null, field: string, isHexColor = false): void {
        if (value === null) return;
        this.overlayState.applyControlChange({
            category: 'point',
            field,
            value: isHexColor ? hexToRgba(value as string) : value,
        });
    }

    aggregationControlChange(value: ControlValue, field: string): void {
        this.overlayState.applyControlChange({ category: 'aggregation', field, value });
    }

    closeRightNav(): void {
        this.ui.closeRightPanel();
    }

    submit(selection: TrackSelection): void {
        const study = this.currentStudy();
        if (this.isSubmitting || !study || selection.identifiers.length === 0) return;

        const request: TrackRequest = {
            StudyId: study.id,
            LocalIdentifiers: selection.identifiers as NonEmptyArray<string>,
            SensorType: selection.sensor,
            GeometryType: 'linestring',
            Options: { EventProfile: selection.profile },
        };

        // Ignore repeated clicks for a moment.
        this.isSubmitting = true;
        this.overlayState.requestEvents(request);
        setTimeout(() => (this.isSubmitting = false), 1000);
    }
}
