import { Injectable, computed, effect, signal, untracked } from '@angular/core';
import { EventSummary } from '../events/event-summary';
import { StreamStatus } from '../deck-gl/deck-overlay.controller';
import { StudyDTO } from '../studies/study';
import { allHidden, groupToggled, isolated, toggled } from '../deck-gl/individual-visibility';
import type { Color } from '@deck.gl/core';
import type { Animal } from '../studies/animal';
import type { Pinned } from '../deck-gl/pin';
import type { TimeWindow } from '../deck-gl/time-filter';
import { readStored, writeStored } from './persistence';

const STORAGE_KEY = 'wt.view';

/** A request that gave no tracks: it failed, or nothing matched. */
export interface StreamIssue {
  kind: 'error' | 'empty';
  message: string;
}

/** What the map, the search panel and the event panel share. */
@Injectable({ providedIn: 'root' })
export class MapStateService {
  private readonly _studies = signal<ReadonlyMap<bigint, StudyDTO>>(new Map());
  private readonly _currentStudy = signal<StudyDTO | null>(null);
  private readonly _focusedStudyId = signal<bigint | null>(null);
  private readonly _eventSummary = signal<EventSummary | null>(null);
  private readonly _pinned = signal<Pinned | null>(null);
  private readonly _shownRequestKey = signal<string | null>(null);
  private readonly _streamStatus = signal<StreamStatus>('standby');
  private readonly _streamIssue = signal<StreamIssue | null>(null);
  private readonly _streamProgress = signal<number | null>(null);
  private readonly _mapLoaded = signal(false);
  private readonly _pointsVisible = signal(readStored<{ markers: boolean }>(STORAGE_KEY).markers ?? true);
  private readonly _endMarkers = signal(readStored<{ endMarkers: boolean }>(STORAGE_KEY).endMarkers ?? true);
  private readonly _catalog = signal<ReadonlyMap<bigint, StudyDTO>>(new Map());
  private readonly _hiddenIndividuals = signal<ReadonlySet<string>>(new Set());
  private readonly _revealedStudy = signal<StudyDTO | null>(null);
  private readonly _timeWindow = signal<TimeWindow | null>(null);
  private readonly _animalDetails = signal<ReadonlyMap<string, Animal>>(new Map());
  private readonly _focused = signal<string | null>(null);
  private readonly _followed = signal<string | null>(null);
  private readonly _colorOverrides = signal<ReadonlyMap<string, Color>>(new Map());

  /** The animal being pointed at in the legend or timeline: the others are drawn faintly. */
  readonly focused = this._focused.asReadonly();
  /** The animal the camera follows during playback. */
  readonly followed = this._followed.asReadonly();
  readonly studies = this._studies.asReadonly();
  /** Every study that has a marker on the map (not just the page the list shows). */
  readonly catalog = this._catalog.asReadonly();
  /** The study whose events are being requested. */
  readonly currentStudy = this._currentStudy.asReadonly();
  /** The study the map should pan to. */
  readonly focusedStudyId = this._focusedStudyId.asReadonly();
  readonly eventSummary = this._eventSummary.asReadonly();
  /** The segment the user clicked, described on a card until it is closed. */
  readonly pinned = this._pinned.asReadonly();
  /** Identifies the request whose events are on the map, so asking for the same thing again can be skipped. */
  readonly shownRequestKey = this._shownRequestKey.asReadonly();
  readonly streamStatus = this._streamStatus.asReadonly();
  /** How much of the events has arrived (0 to 1); null while the size isn't known yet. */
  /** Why the last request gave nothing, or null. The Animals card shows it. */
  readonly streamIssue = this._streamIssue.asReadonly();
  readonly streamProgress = this._streamProgress.asReadonly();
  readonly mapLoaded = this._mapLoaded.asReadonly();
  readonly pointsVisible = this._pointsVisible.asReadonly();
  /** Mark where each animal starts, ends and dies on its track. */
  readonly endMarkers = this._endMarkers.asReadonly();
  /** Animals the user switched off in the legend. They stay loaded, they just aren't drawn. */
  readonly hiddenIndividuals = this._hiddenIndividuals.asReadonly();
  /** The stretch of time the layers are limited to, or null for all of it. */
  readonly timeWindow = this._timeWindow.asReadonly();
  /** From the first event on the map to the last. */
  readonly timeExtent = computed(() => this._eventSummary()?.timeExtent ?? null);
  /** What is known about the animals on the map (sex, species, dates), by identifier. Set when the events are requested. */
  readonly animalDetails = this._animalDetails.asReadonly();
  /** Colors the user picked for single animals. */
  readonly colorOverrides = this._colorOverrides.asReadonly();
  /** A study the user picked on the map, which the study list should show. The list takes it with consumeReveal. */
  readonly revealedStudy = this._revealedStudy.asReadonly();

  constructor() {
    effect(() => {
      const markers = this._pointsVisible();
      const endMarkers = this._endMarkers();
      untracked(() => writeStored(STORAGE_KEY, { markers, endMarkers }));
    });
  }

  setFocused(individual: string | null): void {
    this._focused.set(individual);
  }

  setFollowed(individual: string | null): void {
    this._followed.set(individual);
  }

  toggleIndividual(individual: string): void {
    this._hiddenIndividuals.update(hidden => toggled(hidden, individual));
  }

  isolateIndividual(individual: string): void {
    const all = this._eventSummary()?.currentIndividuals ?? [];
    this._hiddenIndividuals.update(hidden => isolated(all, hidden, individual));
  }

  /** Hides every animal on the map, or shows them all if none is shown. */
  setTimeWindow(window: TimeWindow | null): void {
    this._timeWindow.set(window);
  }

  hideAllIndividuals(): void {
    this._hiddenIndividuals.set(allHidden(this._eventSummary()?.currentIndividuals ?? []));
  }

  /** Hides a group of animals, or shows the group again when it is all hidden. */
  toggleGroup(group: readonly string[]): void {
    this._hiddenIndividuals.update(hidden => groupToggled(hidden, group));
  }

  setAnimalDetails(animals: readonly Animal[]): void {
    this._animalDetails.set(new Map(animals.map(animal => [animal.localIdentifier, animal])));
  }

  /** Gives an animal its own color, or takes it back to the automatic one when `color` is null. */
  setColorOverride(individual: string, color: Color | null): void {
    this._colorOverrides.update(current => {
      const next = new Map(current);
      if (color === null) next.delete(individual);
      else next.set(individual, color);
      return next;
    });
  }

  clearColorOverrides(): void {
    if (this._colorOverrides().size > 0) this._colorOverrides.set(new Map());
  }

  showAllIndividuals(): void {
    if (this._hiddenIndividuals().size > 0) this._hiddenIndividuals.set(new Set());
  }

  revealStudy(study: StudyDTO): void {
    this._revealedStudy.set(study);
  }

  consumeReveal(): StudyDTO | null {
    const study = this._revealedStudy();
    if (study) this._revealedStudy.set(null);
    return study;
  }

  setStudies(studies: ReadonlyMap<bigint, StudyDTO>): void {
    this._studies.set(studies);
  }

  setCatalog(studies: ReadonlyMap<bigint, StudyDTO>): void {
    this._catalog.set(studies);
  }

  setCurrentStudy(study: StudyDTO | null): void {
    this._currentStudy.set(study);
  }

  setFocusedStudy(studyId: bigint | null): void {
    this._focusedStudyId.set(studyId);
  }

  setEventSummary(summary: EventSummary | null): void {
    this._eventSummary.set(summary);
  }

  setPinned(pinned: Pinned | null): void {
    this._pinned.set(pinned);
  }

  setShownRequestKey(key: string | null): void {
    this._shownRequestKey.set(key);
  }

  setStreamStatus(status: StreamStatus): void {
    this._streamStatus.set(status);
  }

  setStreamIssue(issue: StreamIssue | null): void {
    this._streamIssue.set(issue);
  }

  setStreamProgress(progress: number | null): void {
    this._streamProgress.set(progress);
  }

  setMapLoaded(loaded: boolean): void {
    this._mapLoaded.set(loaded);
  }

  setEndMarkers(on: boolean): void {
    this._endMarkers.set(on);
  }

  togglePointsVisibility(): void {
    this._pointsVisible.update(visible => !visible);
  }
}
