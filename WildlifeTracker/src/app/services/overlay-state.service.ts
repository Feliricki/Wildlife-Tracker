import { Injectable, signal } from '@angular/core';
import { Subject } from 'rxjs';
import { ControlChange } from '../deckGL/layer-control-change';
import { LayerType } from '../deckGL/layer-type';
import { EventRequest } from '../studies/event-request';

/**
 * Connects the panels that issue overlay commands to the map that carries them out.
 * Which layer is selected is state (a signal). Control edits and event requests are one-off
 * commands, so they are streams: two identical edits in a row must both reach the map.
 */
@Injectable({ providedIn: 'root' })
export class OverlayStateService {
  private readonly _currentLayer = signal(LayerType.Arc);
  readonly currentLayer = this._currentLayer.asReadonly();

  private readonly controlChanges = new Subject<ControlChange>();
  private readonly eventRequests = new Subject<EventRequest>();
  readonly controlChange$ = this.controlChanges.asObservable();
  readonly eventRequest$ = this.eventRequests.asObservable();

  setCurrentLayer(layer: LayerType): void {
    this._currentLayer.set(layer);
  }

  applyControlChange(change: ControlChange): void {
    this.controlChanges.next(change);
  }

  requestEvents(request: EventRequest): void {
    this.eventRequests.next(request);
  }
}
