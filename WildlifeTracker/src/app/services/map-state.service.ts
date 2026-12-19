import { Injectable, effect, signal, untracked } from '@angular/core';
import { EventSummary } from '../events/event-summary';
import { StreamStatus } from '../deck-gl/deck-overlay.controller';
import { StudyDTO } from '../studies/study';
import { readStored, writeStored } from './persistence';

const STORAGE_KEY = 'wt.view';

/** What the map, the search panel and the event panel share. */
@Injectable({ providedIn: 'root' })
export class MapStateService {
  private readonly _studies = signal<ReadonlyMap<bigint, StudyDTO>>(new Map());
  private readonly _currentStudy = signal<StudyDTO | null>(null);
  private readonly _focusedStudyId = signal<bigint | null>(null);
  private readonly _eventSummary = signal<EventSummary | null>(null);
  private readonly _streamStatus = signal<StreamStatus>('standby');
  private readonly _streamProgress = signal<number | null>(null);
  private readonly _mapLoaded = signal(false);
  private readonly _pointsVisible = signal(readStored<{ markers: boolean }>(STORAGE_KEY).markers ?? true);
  private readonly _revealedStudy = signal<StudyDTO | null>(null);

  readonly studies = this._studies.asReadonly();
  /** The study whose events are being requested. */
  readonly currentStudy = this._currentStudy.asReadonly();
  /** The study the map should pan to. */
  readonly focusedStudyId = this._focusedStudyId.asReadonly();
  readonly eventSummary = this._eventSummary.asReadonly();
  readonly streamStatus = this._streamStatus.asReadonly();
  /** How much of the events has arrived (0 to 1); null while the size isn't known yet. */
  readonly streamProgress = this._streamProgress.asReadonly();
  readonly mapLoaded = this._mapLoaded.asReadonly();
  readonly pointsVisible = this._pointsVisible.asReadonly();
  /** A study the user picked on the map, which the study list should show. The list takes it with consumeReveal. */
  readonly revealedStudy = this._revealedStudy.asReadonly();

  constructor() {
    effect(() => {
      const markers = this._pointsVisible();
      untracked(() => writeStored(STORAGE_KEY, { markers }));
    });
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

  setCurrentStudy(study: StudyDTO | null): void {
    this._currentStudy.set(study);
  }

  setFocusedStudy(studyId: bigint | null): void {
    this._focusedStudyId.set(studyId);
  }

  setEventSummary(summary: EventSummary | null): void {
    this._eventSummary.set(summary);
  }

  setStreamStatus(status: StreamStatus): void {
    this._streamStatus.set(status);
  }

  setStreamProgress(progress: number | null): void {
    this._streamProgress.set(progress);
  }

  setMapLoaded(loaded: boolean): void {
    this._mapLoaded.set(loaded);
  }

  togglePointsVisibility(): void {
    this._pointsVisible.update(visible => !visible);
  }
}
