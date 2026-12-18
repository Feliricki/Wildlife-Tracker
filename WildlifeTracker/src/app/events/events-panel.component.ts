import { ChangeDetectionStrategy, Component, computed, effect, inject, untracked } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatTabsModule } from '@angular/material/tabs';
import { catchError, map, of, startWith, switchMap } from 'rxjs';
import { LoadState } from '../shared/load-state';
import { NonEmptyArray } from '../shared/non-empty-array';
import { MapStateService } from '../services/map-state.service';
import { OverlayStateService } from '../services/overlay-state.service';
import { LayoutStateService } from '../services/layout-state.service';
import { Animal } from '../studies/animal';
import { TrackRequest } from '../studies/track-request';
import { filterForLocationsSensors } from '../studies/location-sensors';
import { StudyService } from '../studies/study.service';
import { IndividualSelectionFormComponent, TrackSelection, VisualizationControlsComponent } from './components';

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
    private readonly overlayState = inject(OverlayStateService);
    private readonly ui = inject(LayoutStateService);
    private readonly mapState = inject(MapStateService);

    readonly currentStudy = this.mapState.currentStudy;
    readonly isSmallScreen = this.ui.isSmallScreen;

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
