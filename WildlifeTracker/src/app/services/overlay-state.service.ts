import { Injectable, signal } from '@angular/core';
import { Subject } from 'rxjs';
import { ControlChange, LayerOverrides } from '../deck-gl/layer-control-change';
import { LayerType } from '../deck-gl/layer-type';
import { TrackRequest } from '../studies/track-request';

/**
 * Connects the panels that issue overlay commands to the map that carries them out.
 * Which layer is selected is state (a signal). Control edits and event requests are one-off
 * commands, so they are streams: two identical edits in a row must both reach the map.
 */
@Injectable({ providedIn: 'root' })
export class OverlayStateService {
  private readonly _currentLayer = signal(LayerType.Arc);
  readonly currentLayer = this._currentLayer.asReadonly();

  /** What the user has set so far, so the controls can show it. The map keeps its own copy to build layers from. */
  private readonly _controlValues = signal<LayerOverrides>({ path: {}, point: {}, aggregation: {} });
  readonly controlValues = this._controlValues.asReadonly();

  private readonly controlChanges = new Subject<ControlChange>();
  private readonly eventRequests = new Subject<TrackRequest>();
  readonly controlChange$ = this.controlChanges.asObservable();
  readonly eventRequest$ = this.eventRequests.asObservable();

  setCurrentLayer(layer: LayerType): void {
    this._currentLayer.set(layer);
  }

  applyControlChange(change: ControlChange): void {
    this._controlValues.update(values => ({
      ...values,
      [change.category]: { ...values[change.category], [change.field]: change.value },
    }));
    this.controlChanges.next(change);
  }

  requestEvents(request: TrackRequest): void {
    this.eventRequests.next(request);
  }
}
