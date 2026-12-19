import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { LayoutStateService } from './layout-state.service';
import { MapStateService } from './map-state.service';
import { readStored, writeStored } from './persistence';

export type HintId = 'start' | 'trackStyle';

const STORAGE_KEY = 'wt.hints';
const HINT_IDS: readonly HintId[] = ['start', 'trackStyle'];

export interface Hint {
  id: HintId;
  text: string;
}

/**
 * The first-time hints. Each is shown once: until the user closes it, or does what it points at.
 * Which ones were seen is kept between visits.
 */
@Injectable({ providedIn: 'root' })
export class HintService {
  private readonly mapState = inject(MapStateService);
  private readonly layout = inject(LayoutStateService);

  private readonly dismissed = signal<ReadonlySet<HintId>>(new Set(storedDismissed()));

  /** The hint to show now, if any. Only one at a time. */
  readonly current = computed<Hint | null>(() => {
    const dismissed = this.dismissed();
    const hasEvents = this.mapState.eventSummary() !== null;

    if (!dismissed.has('start') && this.mapState.mapLoaded() && !hasEvents && this.mapState.currentStudy() === null) {
      return { id: 'start', text: 'Click a study marker on the map, or pick one from the Studies list, to see its animals.' };
    }
    if (!dismissed.has('trackStyle') && hasEvents && !this.layout.isOpen('display')) {
      return { id: 'trackStyle', text: 'Hover a track for details. Open Track style to change colors and line width.' };
    }
    return null;
  });

  constructor() {
    // Doing what a hint points at is as good as closing it.
    effect(() => {
      if (this.mapState.currentStudy() !== null) untracked(() => this.dismiss('start'));
    });
    effect(() => {
      if (this.layout.isOpen('display')) untracked(() => this.dismiss('trackStyle'));
    });
    effect(() => {
      const dismissed = [...this.dismissed()];
      untracked(() => writeStored(STORAGE_KEY, { dismissed }));
    });
  }

  dismiss(id: HintId): void {
    if (this.dismissed().has(id)) return;
    this.dismissed.update(current => new Set(current).add(id));
  }
}

function storedDismissed(): HintId[] {
  const { dismissed } = readStored<{ dismissed: unknown }>(STORAGE_KEY);
  return Array.isArray(dismissed) ? dismissed.filter((id): id is HintId => HINT_IDS.includes(id)) : [];
}
