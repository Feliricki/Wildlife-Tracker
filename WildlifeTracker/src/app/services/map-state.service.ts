import { Injectable, signal } from '@angular/core';
import { EventSummary } from '../events/event-summary';
import { StreamStatus } from '../deck-gl/deck-overlay.controller';
import { StudyDTO } from '../studies/study';

/** What the map, the search panel and the event panel share. */
@Injectable({ providedIn: 'root' })
export class MapStateService {
  private readonly _studies = signal<ReadonlyMap<bigint, StudyDTO>>(new Map());
  private readonly _currentStudy = signal<StudyDTO | null>(null);
  private readonly _focusedStudyId = signal<bigint | null>(null);
  private readonly _eventSummary = signal<EventSummary | null>(null);
  private readonly _streamStatus = signal<StreamStatus>('standby');
  private readonly _mapLoaded = signal(false);
  private readonly _pointsVisible = signal(true);

  readonly studies = this._studies.asReadonly();
  /** The study whose events are being requested. */
  readonly currentStudy = this._currentStudy.asReadonly();
  /** The study the map should pan to. */
  readonly focusedStudyId = this._focusedStudyId.asReadonly();
  readonly eventSummary = this._eventSummary.asReadonly();
  readonly streamStatus = this._streamStatus.asReadonly();
  readonly mapLoaded = this._mapLoaded.asReadonly();
  readonly pointsVisible = this._pointsVisible.asReadonly();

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

  setMapLoaded(loaded: boolean): void {
    this._mapLoaded.set(loaded);
  }

  togglePointsVisibility(): void {
    this._pointsVisible.update(visible => !visible);
  }
}
