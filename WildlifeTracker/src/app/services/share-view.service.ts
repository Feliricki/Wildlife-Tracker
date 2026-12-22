import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { toast } from '@spartan-ng/brain/sonner';
import { COLOR_BY_VALUES, ColorBy } from '../deck-gl/color-by';
import { LAYER_TYPES, LayerType } from '../deck-gl/layer-type';
import { ShareState, fromShareParams, toShareParams } from '../studies/share-view';
import { MapStateService } from './map-state.service';
import { OverlayStateService } from './overlay-state.service';

const EXTRA_PARAMS = ['a', 'p', 's', 'from', 'to', 'w', 'layer', 'color'];

type Pending = Partial<ShareState> & { study: string };

/**
 * Makes a link of what is on screen, and restores a view from one: the study, the animals and how they were asked for,
 * the time window, and how they are drawn. The address only carries `?study=` while browsing; the rest is added to a link
 * when it is copied, and is read once at startup and then removed from the address.
 */
@Injectable({ providedIn: 'root' })
export class ShareViewService {
  private readonly router = inject(Router);
  private readonly mapState = inject(MapStateService);
  private readonly overlay = inject(OverlayStateService);

  private readonly _pending = signal<Pending | null>(null);
  /** What a link asked for that is still to be done; null when nothing. */
  readonly pending = this._pending.asReadonly();
  private window: readonly [number, number] | undefined;

  constructor() {
    const queryParams = this.router.parseUrl(this.router.url).queryParams;
    const read = fromShareParams(queryParams);
    if (read === null) return;

    if (read.layer !== undefined && LAYER_TYPES.includes(read.layer as LayerType)) this.overlay.setCurrentLayer(read.layer as LayerType);
    if (read.color !== undefined && (COLOR_BY_VALUES as readonly string[]).includes(read.color)) this.overlay.setColorBy(read.color as ColorBy);
    this.window = read.window;
    // Only a link that names animals has something to load.
    if (read.animals !== undefined) this._pending.set(read);
    else this.cleanAddress();

    // The window can only be set once there are events to put it on.
    effect(() => {
      const summary = this.mapState.eventSummary();
      if (summary === null || this.window === undefined || this._pending() !== null) return;
      const window = this.window;
      untracked(() => {
        this.window = undefined;
        this.mapState.setTimeWindow(window);
      });
    });
  }

  /** The animals have been asked for (or could not be). */
  animalsHandled(): void {
    this._pending.set(null);
    this.cleanAddress();
  }

  /** The link to this view. Null when no study is selected. */
  link(): string | null {
    const study = this.mapState.currentStudy();
    if (study === null) return null;
    const request = this.overlay.lastRequest();
    const mine = request !== null && String(request.StudyId) === String(study.id) && this.mapState.eventSummary() !== null;
    const state: ShareState = {
      study: String(study.id),
      animals: mine ? (request.AllIndividuals ? 'all' : (request.LocalIdentifiers ?? [])) : [],
      profile: mine ? request.Options.EventProfile : undefined,
      sensor: mine ? request.SensorType : undefined,
      from: mine ? request.Options.TimestampStart : undefined,
      to: mine ? request.Options.TimestampEnd : undefined,
      window: mine ? (this.mapState.timeWindow() ?? undefined) : undefined,
      layer: this.overlay.currentLayer(),
      color: this.overlay.colorBy(),
    };
    const url = new URL(window.location.href);
    url.search = new URLSearchParams(toShareParams(state)).toString();
    url.hash = '';
    return url.toString();
  }

  async copyLink(): Promise<void> {
    const link = this.link();
    if (link === null) {
      toast.info('Pick a study first, then share it.');
      return;
    }
    try {
      await navigator.clipboard.writeText(link);
      toast.success('Link copied. It opens this study with the same animals, time window and colors.');
    } catch {
      // Clipboard access needs a secure page and the user's permission; the link is shown so it can still be copied by hand.
      window.prompt('Copy this link', link);
    }
  }

  private cleanAddress(): void {
    const cleared = Object.fromEntries(EXTRA_PARAMS.map(key => [key, null]));
    void this.router.navigate([], { queryParams: cleared, queryParamsHandling: 'merge', replaceUrl: true });
  }
}
