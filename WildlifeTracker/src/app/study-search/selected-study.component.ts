import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideX } from '@ng-icons/lucide';
import { HlmButton } from '@spartan-ng/helm/button';
import { catchError, map, of, startWith, switchMap } from 'rxjs';
import { IndividualSelectionFormComponent, TrackSelection } from '../events/components';
import { LoadState } from '../shared/load-state';
import { NonEmptyArray } from '../shared/non-empty-array';
import { MapStateService } from '../services/map-state.service';
import { OverlayStateService } from '../services/overlay-state.service';
import { Animal } from '../studies/animal';
import { filterForLocationsSensors } from '../studies/location-sensors';
import { StudyService } from '../studies/study.service';
import { TrackRequest } from '../studies/track-request';

/** The animals of the selected study, and how far loading them has got. */
interface AnimalList {
  state: LoadState;
  animals: readonly Animal[];
}

// One shared empty list, so that switching between states without animals doesn't look like a new list.
const NO_ANIMALS: readonly Animal[] = [];
const NO_STUDY: AnimalList = { state: 'idle', animals: NO_ANIMALS };

/** The study whose events are being requested: its animals, the sensor and profile, and the button that loads them. */
@Component({
  selector: 'app-selected-study',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgIcon, HlmButton, IndividualSelectionFormComponent],
  viewProviders: [provideIcons({ lucideX })],
  template: `
    @if (study(); as study) {
      <section class="mb-3 rounded-lg border bg-background p-3" aria-label="Selected study">
        <div class="mb-3 flex items-start justify-between gap-2">
          <div class="min-w-0">
            <p class="text-xs text-muted-foreground">Selected study</p>
            <h3 class="font-medium leading-snug">{{ study.name }}</h3>
          </div>
          <button hlmBtn variant="ghost" size="icon-xs" type="button" aria-label="Clear the selected study" (click)="clear()">
            <ng-icon name="lucideX" />
          </button>
        </div>
        <p class="mb-3 -mt-1 text-[11px] text-muted-foreground">Data from Movebank.org, study ID {{ study.id }}. Full acknowledgements are under Details.</p>
        <app-individual-selection-form [animals]="animals()" [loadState]="loadState()" [sensors]="sensors()"
          [firstDate]="study.timestampFirstDeployedLocation" [lastDate]="study.timestampLastDeployedLocation"
          (submitted)="submit($event)" />
      </section>
    }
  `,
})
export class SelectedStudyComponent {
  private readonly studyService = inject(StudyService);
  private readonly overlayState = inject(OverlayStateService);
  private readonly mapState = inject(MapStateService);

  protected readonly study = this.mapState.currentStudy;
  private readonly studyId = computed(() => this.study()?.id);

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

  protected readonly animals = computed(() => this.animalList().animals);
  protected readonly loadState = computed(() => this.animalList().state);
  protected readonly sensors = computed(() => filterForLocationsSensors(this.study()?.sensorTypeIds));

  private isSubmitting = false;

  /** Emits "loading" at once, then the animals, or "error" if the request fails. */
  private loadAnimals(studyId: bigint) {
    return this.studyService.loadAnimals(studyId).pipe(
      map((animals): AnimalList => ({ state: 'loaded', animals })),
      catchError(() => of<AnimalList>({ state: 'error', animals: NO_ANIMALS })),
      startWith<AnimalList>({ state: 'loading', animals: NO_ANIMALS }),
    );
  }

  protected clear(): void {
    this.mapState.setCurrentStudy(null);
  }

  protected submit(selection: TrackSelection): void {
    const study = this.study();
    if (this.isSubmitting || !study || selection.identifiers.length === 0) return;

    const request: TrackRequest = {
      StudyId: study.id,
      LocalIdentifiers: selection.identifiers as NonEmptyArray<string>,
      SensorType: selection.sensor,
      GeometryType: 'linestring',
      Options: { EventProfile: selection.profile, TimestampStart: selection.start, TimestampEnd: selection.end },
    };

    // Ignore repeated clicks for a moment.
    this.isSubmitting = true;
    this.overlayState.requestEvents(request);
    setTimeout(() => (this.isSubmitting = false), 1000);
  }
}
