import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, Signal, WritableSignal, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormArray, FormBuilder, FormControl } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatTabsModule } from '@angular/material/tabs';
import { distinctUntilChanged, tap } from 'rxjs';
import type { Color } from '@deck.gl/core';
import { ControlValue } from '../deck-gl/layer-control-change';
import { LayerCategory, layerCategory } from '../deck-gl/layer-type';
import { FormDataSource, SourceState } from '../shared/form-data-source';
import { NonEmptyArray } from '../shared/non-empty-array';
import { MapStateService } from '../services/map-state.service';
import { OverlayStateService } from '../services/overlay-state.service';
import { LayoutStateService } from '../services/layout-state.service';
import { TrackOptions, EventProfiles } from '../studies/track-options';
import { TrackRequest } from '../studies/track-request';
import { IndividualJsonDTO } from '../studies/json-results/individual-json-dto';
import { TagJsonDTO } from '../studies/json-results/tag-json-dto';
import { filterForLocationsSensors } from '../studies/location-sensors';
import { StudyService } from '../studies/study.service';
import { hexToRgba } from './color-utils';
import { IndividualSelectionFormComponent, VisualizationControlsComponent } from './components';
import { EVENT_PROFILE_OPTIONS } from './event-profile-options';
import { checkboxOptionSelectedValidator } from './validators/validate-checkbox';
import { sensorValidator } from './validators/sensor-validator';

/** Colors offered for the aggregation layers. */
const COLOR_RANGE_THEMES: Color[][] = [
  [[255, 255, 178], [254, 217, 118], [254, 178, 76], [253, 141, 60], [240, 59, 32], [189, 0, 38]],
  [[1, 152, 189], [73, 227, 206], [216, 254, 181], [254, 237, 177], [254, 173, 84], [209, 55, 78]],
  [[0, 25, 0, 25], [0, 85, 0, 85], [0, 127, 0, 127], [0, 170, 0, 170], [0, 190, 0, 190], [0, 255, 0, 255]],
];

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
export class EventsPanelComponent implements OnInit {
    private readonly studyService = inject(StudyService);
    private readonly formBuilder = inject(FormBuilder);
    private readonly overlayState = inject(OverlayStateService);
    private readonly ui = inject(LayoutStateService);
    private readonly mapState = inject(MapStateService);
    private readonly destroyRef = inject(DestroyRef);

    readonly currentStudy = this.mapState.currentStudy;
    readonly eventSummary = this.mapState.eventSummary;
    readonly currentLayer = this.overlayState.currentLayer;
    readonly category: Signal<LayerCategory> = computed(() => layerCategory(this.currentLayer()));
    readonly isSmallScreen = this.ui.isSmallScreen;

    readonly eventProfilesOptions = EVENT_PROFILE_OPTIONS;
    readonly colorRangeThemes = COLOR_RANGE_THEMES;
    readonly displayedColumns = ['select', 'name'];
    readonly selectedEventProfile = EVENT_PROFILE_OPTIONS[0].value;
    readonly currentLocationSensors: WritableSignal<string[]> = signal([]);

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

    readonly eventForm = this.formBuilder.nonNullable.group({
        eventProfiles: this.formBuilder.nonNullable.control<EventProfiles>('EURING_01'),
        sensorForm: this.formBuilder.control<string | null>(null),
        checkboxes: new FormArray<FormControl<boolean>>([]),
    }, {
        validators: [checkboxOptionSelectedValidator(), sensorValidator()],
        updateOn: 'change',
    });

    readonly tableSource = new FormDataSource(this.studyService, this.checkboxForm);

    private currentSortOrder: 'asc' | 'desc' = 'asc';
    private isSubmitting = false;

    constructor() {
        const studyId = computed(() => this.currentStudy()?.id);
        effect(() => {
            if (studyId() === undefined) return;
            untracked(() => this.onStudySelected());
        });
    }

    ngOnInit(): void {
        this.eventForm.disable();

        this.tableSource.DataStateAsObservable
            .pipe(
                distinctUntilChanged(),
                tap(state => this.onTableStateChange(state)),
                takeUntilDestroyed(this.destroyRef),
            )
            .subscribe();
    }

    private onStudySelected(): void {
        const study = this.currentStudy();
        if (!study) return;

        this.eventForm.enable();
        this.checkboxForm.clear();
        this.currentLocationSensors.set(filterForLocationsSensors(study.sensorTypeIds));
        this.tableSource.getAnimalData(study.id, this.currentSortOrder);
        this.ui.openRightPanel();
    }

    private onTableStateChange(state: SourceState): void {
        switch (state) {
            case 'loading':
            case 'error':
                this.checkboxForm.disable();
                break;
            case 'loaded':
                this.eventForm.markAsPristine();
                this.checkboxForm.enable();
                this.sensorForm.setValue(this.currentLocationSensors().at(0) ?? null);
                break;
            case 'initial':
                this.eventForm.disable();
                break;
        }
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

    // These are handed to the selection form as inputs, so they are arrow functions to keep `this`.
    readonly toggleRow = (index: number): void => this.tableSource.toggleRow(index);

    readonly toggleAllRows = (): void => {
        this.tableSource.toggleAllRows();
        this.eventForm.markAsDirty();
    };

    readonly trackById = (index: number): number => index;

    readonly getIndividual = (index: number): Signal<TagJsonDTO | IndividualJsonDTO | null> =>
        this.tableSource.getIndividual(index);

    get tableState(): Signal<SourceState> {
        return this.tableSource.TableState;
    }

    get isAllSelected(): Signal<boolean> {
        return this.tableSource.IsAllSelected;
    }

    get isPartiallySelected(): Signal<boolean> {
        return this.tableSource.IsPartiallySelected;
    }

    get checkboxForm(): FormArray<FormControl<boolean>> {
        return this.eventForm.controls.checkboxes;
    }

    get sensorForm(): FormControl<string | null> {
        return this.eventForm.controls.sensorForm;
    }

    submitForm(): void {
        if (this.isSubmitting || this.eventForm.invalid) return;

        const study = this.currentStudy();
        const sensor = this.sensorForm.value;
        if (!study || this.tableState() !== 'loaded' || sensor == null) return;

        const eventProfiles = this.eventForm.controls.eventProfiles;
        const options: TrackOptions = {
            EventProfile: eventProfiles.valid ? eventProfiles.value : undefined,
        };
        const request: TrackRequest = {
            StudyId: study.id,
            LocalIdentifiers: this.tableSource.taggedAndSelectedIndividuals() as NonEmptyArray<string>,
            SensorType: sensor,
            GeometryType: 'linestring',
            Options: options,
        };

        // Ignore repeated clicks for a moment.
        this.isSubmitting = true;
        this.overlayState.requestEvents(request);
        setTimeout(() => (this.isSubmitting = false), 1000);
    }
}
