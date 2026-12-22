import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideBird, lucideInfo, lucideTriangleAlert, lucideX } from '@ng-icons/lucide';
import { HlmButton } from '@spartan-ng/helm/button';
import { catchError, map, of, startWith, switchMap, tap } from 'rxjs';
import { IndividualSelectionFormComponent, TrackSelection } from '../events/components';
import { LayoutStateService } from '../services/layout-state.service';
import { LoadState } from '../shared/load-state';
import { LoadFailure, describeLoadError } from '../shared/load-errors';
import { NonEmptyArray } from '../shared/non-empty-array';
import { MapStateService } from '../services/map-state.service';
import { ShareViewService } from '../services/share-view.service';
import { OverlayStateService } from '../services/overlay-state.service';
import { Animal } from '../studies/animal';
import { filterForLocationsSensors } from '../studies/location-sensors';
import { cacheAnimals, readCachedAnimals, writeSelection } from '../studies/study-cache';
import { EventAttributes, StudyService } from '../studies/study.service';
import { TrackRequest, selectsEvery } from '../studies/track-request';

/** The animals of the selected study, and how far loading them has got. */
interface AnimalList {
  /** The study the animals belong to, so what is ticked is never kept under another study. */
  studyId?: string;
  state: LoadState;
  animals: readonly Animal[];
  /** Why loading failed, when it did. */
  failure?: LoadFailure;
}

// One shared empty list, so that switching between states without animals doesn't look like a new list.
const NO_ANIMALS: readonly Animal[] = [];
const NO_STUDY: AnimalList = { state: 'idle', animals: NO_ANIMALS };
const NONE: ReadonlySet<string> = new Set();

/**
 * The animals card: the selected study, which of its animals are on the map, and the form that changes that.
 * It stays alive while closed (the tracker view only hides it), so what was ticked is still ticked on return.
 */
@Component({
  selector: 'app-animals-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DecimalPipe, NgIcon, HlmButton, IndividualSelectionFormComponent],
  viewProviders: [provideIcons({ lucideBird, lucideInfo, lucideTriangleAlert, lucideX })],
  host: { class: 'block' },
  template: `
      @if (study(); as study) {
        <div class="mb-3 flex items-start justify-between gap-2">
          <div class="min-w-0">
            <p class="text-xs text-muted-foreground">Selected study</p>
            <h3 class="font-medium leading-snug">{{ study.name }}</h3>
            <p class="mt-0.5 text-[11px] text-muted-foreground">Data from Movebank.org, study ID {{ study.id }}. Full acknowledgements are under Details in the study list.</p>
          </div>
          <button hlmBtn variant="ghost" size="icon-xs" type="button" aria-label="Clear the selected study" (click)="clear()">
            <ng-icon name="lucideX" />
          </button>
        </div>

        <p class="-mt-1 mb-3 text-[11px] text-muted-foreground" data-testid="study-facts">{{ facts() }}</p>

        @if (onMap(); as summary) {
          <p class="tint-animals wt-tint mb-3 rounded-lg px-2.5 py-1.5 text-xs" role="status">
            On the map: <strong>{{ summary.numberOfIndividuals }}</strong>
            {{ summary.numberOfIndividuals === 1 ? 'animal' : 'animals' }}, {{ summary.numberOfEvents | number }} events
          </p>
        }

        @if (issue(); as problem) {
          <p class="mb-3 flex items-start gap-2 rounded-lg border px-2.5 py-2 text-xs"
            [class.border-destructive]="problem.kind === 'error'" [class.text-destructive]="problem.kind === 'error'"
            [attr.role]="problem.kind === 'error' ? 'alert' : 'status'">
            <ng-icon [name]="problem.kind === 'error' ? 'lucideTriangleAlert' : 'lucideInfo'" class="mt-px shrink-0" />
            <span class="flex-1">{{ problem.message }}</span>
            @if (problem.kind === 'error') {
              <button hlmBtn variant="outline" size="sm" type="button" class="h-6 shrink-0 px-2 text-xs" (click)="tryAgain()">Try again</button>
            }
          </p>
        }

        <app-individual-selection-form [animals]="animals()" [studyId]="animalList().studyId" [shownKey]="mapState.shownRequestKey()"
          [loadState]="loadState()" [errorMessage]="animalList().failure?.message ?? null" [canRetry]="animalList().failure?.retryable ?? true" [sensors]="sensors()"
          [firstDate]="study.timestampFirstDeployedLocation" [lastDate]="study.timestampLastDeployedLocation"
          [onMap]="onMapIdentifiers()" (submitted)="submit($event)" (retry)="retry.update(n => n + 1)" (refresh)="retry.update(n => n + 1)" />
      } @else {
        <div class="flex flex-col items-center gap-2 py-4 text-center">
          <ng-icon name="lucideBird" class="text-3xl text-muted-foreground" />
          <p class="max-w-[16rem] text-xs text-muted-foreground">
            Pick a study, from the list or by clicking a marker on the map, then choose its animals here.
          </p>
          <button hlmBtn variant="outline" size="sm" type="button" (click)="layout.open('studies')">Browse studies</button>
        </div>
      }
  `,
})
export class AnimalsPanelComponent {
  protected readonly layout = inject(LayoutStateService);
  private readonly studyService = inject(StudyService);
  private readonly overlayState = inject(OverlayStateService);
  protected readonly mapState = inject(MapStateService);

  protected readonly study = this.mapState.currentStudy;
  /** What is drawn now, when it belongs to the selected study's animals. */
  protected readonly onMap = this.mapState.eventSummary;
  protected readonly issue = this.mapState.streamIssue;
  /** Bumped by "Try again" to load the animals of the study once more. */
  protected readonly retry = signal(0);
  protected readonly onMapIdentifiers = computed(() => this.mapState.eventSummary()?.currentIndividuals ?? NONE);
  private readonly studyId = computed(() => this.study()?.id);

  // Whenever the selected study changes, load its animals.
  //
  // switchMap is what makes this safe: it maps each study id to a request and unsubscribes from the previous
  // request when a new id arrives. Clicking through studies quickly therefore never lets a slow answer for
  // an earlier study overwrite the list of the current one, and the cancelled requests are abandoned.
  //
  // The animals of a study are kept in the browser for a few days, so reopening the page or coming back to a study
  // asks for nothing. "Refresh" and "Try again" ask the server regardless.
  protected readonly animalList = toSignal(
    toObservable(computed(() => ({ id: this.studyId(), attempt: this.retry() }))).pipe(
      switchMap(({ id, attempt }) => {
        const forced = attempt !== this.handledAttempt;
        this.handledAttempt = attempt;
        return id === undefined ? of(NO_STUDY) : this.loadAnimals(id, forced);
      }),
    ),
    { initialValue: NO_STUDY },
  );

  protected readonly animals = computed(() => this.animalList().animals);
  protected readonly loadState = computed(() => this.animalList().state);
  protected readonly sensors = computed(() => filterForLocationsSensors(this.study()?.sensorTypeIds));

  /**
   * What the study's events record besides place and time, asked once its animals are known (so the requests to Movebank
   * stay one after another). `null` while unknown, and when the question could not be answered.
   */
  private readonly recorded = toSignal(
    toObservable(computed(() => { const list = this.animalList(); return list.state === 'loaded' ? (list.studyId ?? null) : null; })).pipe(
      switchMap(id => id === null ? of(null) : this.studyService.getEventAttributes(BigInt(id)).pipe(catchError(() => of(null)), startWith(null))),
    ),
    { initialValue: null as EventAttributes | null },
  );

  /** One line about the selected study, from what is known before any events are loaded. */
  protected readonly facts = computed(() => {
    const study = this.study();
    if (!study) return '';
    const parts: string[] = [];
    const years = yearRange(study.timestampFirstDeployedLocation, study.timestampLastDeployedLocation);
    if (years) parts.push(`Tracked ${years}`);
    if (study.numberOfIndividuals > 0) parts.push(`${study.numberOfIndividuals.toLocaleString()} animals`);
    const recorded = this.recorded();
    if (recorded !== null && this.animalList().studyId === String(study.id)) {
      const extras = [recorded.altitude ? 'altitude' : null, recorded.groundSpeed ? 'tag speed' : null].filter(Boolean);
      parts.push(extras.length > 0 ? `records ${extras.join(' and ')}` : 'no altitude or tag speed');
    }
    return parts.join(' · ');
  });

  private isSubmitting = false;
  private handledAttempt = 0;
  private readonly share = inject(ShareViewService);

  constructor() {
    // A link that names animals: once the study's animals are known, ask for the events the link described.
    effect(() => {
      const pending = this.share.pending();
      const study = this.study();
      const list = this.animalList();
      if (pending === null || study === undefined || study === null || String(study.id) !== pending.study) return;
      if (list.state !== 'loaded' || list.studyId !== pending.study) return;
      untracked(() => {
        const names = this.animals().map(animal => animal.localIdentifier);
        const wanted = pending.animals === 'all' ? names : names.filter(name => (pending.animals as readonly string[]).includes(name));
        const sensor = pending.sensor ?? this.sensors()[0];
        if (wanted.length > 0 && sensor !== undefined) {
          // Remembered before the form reads it, so the boxes show what the link loaded.
          writeSelection(study.id, { identifiers: wanted, sensor });
          this.submit({ profile: (pending.profile ?? 'EURING_01') as TrackSelection['profile'], sensor, identifiers: wanted, start: pending.from, end: pending.to });
        }
        this.share.animalsHandled();
      });
    });
  }

  /** Emits "loading" at once, then the animals, or "error" if the request fails. */
  private loadAnimals(studyId: bigint, forced: boolean) {
    const id = String(studyId);
    const cached = forced ? null : readCachedAnimals(id);
    if (cached !== null) return of<AnimalList>({ studyId: id, state: 'loaded', animals: cached });

    return this.studyService.loadAnimals(studyId).pipe(
      tap(animals => cacheAnimals(id, animals)),
      map((animals): AnimalList => ({ studyId: id, state: 'loaded', animals })),
      catchError(error => of<AnimalList>({ studyId: id, state: 'error', animals: NO_ANIMALS, failure: describeLoadError(error, 'The animals of this study') })),
      startWith<AnimalList>({ studyId: id, state: 'loading', animals: NO_ANIMALS }),
    );
  }

  protected tryAgain(): void {
    this.isSubmitting = false;
    this.overlayState.retryEvents();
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
      AllIndividuals: selectsEvery(selection.identifiers, this.animals().map(animal => animal.localIdentifier)),
      SensorType: selection.sensor,
      GeometryType: 'linestring',
      Options: { EventProfile: selection.profile, TimestampStart: selection.start, TimestampEnd: selection.end },
    };

    // What is known about these animals goes to the legend and to the colors by sex and species.
    const chosen = new Set(selection.identifiers);
    this.mapState.setAnimalDetails(this.animals().filter(animal => chosen.has(animal.localIdentifier)));

    // Ignore repeated clicks for a moment.
    this.isSubmitting = true;
    this.overlayState.requestEvents(request);
    setTimeout(() => (this.isSubmitting = false), 1000);
  }
}

/** "2019–2022", "2020", or null when the study has no dates. */
function yearRange(first?: Date | string, last?: Date | string): string | null {
  const year = (value?: Date | string) => (value ? new Date(value).getUTCFullYear() : NaN);
  const a = year(first), b = year(last);
  if (Number.isNaN(a) && Number.isNaN(b)) return null;
  if (Number.isNaN(a) || Number.isNaN(b) || a === b) return String(Number.isNaN(a) ? b : a);
  return `${a}–${b}`;
}
