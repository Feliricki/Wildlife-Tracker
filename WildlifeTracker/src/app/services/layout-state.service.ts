import { Injectable, computed, effect, signal, untracked } from '@angular/core';
import { readStored, writeStored } from './persistence';

/** The panels the rail opens. */
export type PanelId = 'studies' | 'animals' | 'display' | 'map';

/** The order the panels are laid out in, however they were opened. */
export const PANEL_IDS: readonly PanelId[] = ['studies', 'animals', 'display', 'map'];

/** Two panels fit side by side from this width up. */
export const TWO_PANEL_MIN_WIDTH = 1100;
/** Below this width the rail becomes a bottom bar and panels become sheets. */
export const MOBILE_MAX_WIDTH = 767;

const STORAGE_KEY = 'wt.layout';

/**
 * Which panels are open and how big the screen is.
 *
 * Wide screens can show two panels at once, the newest next to the older one.
 * Narrower screens show one, and phones show it as a bottom sheet.
 */
@Injectable({ providedIn: 'root' })
export class LayoutStateService {
  /** Open panels, least recently opened first. */
  private readonly _openPanels = signal<readonly PanelId[]>(storedPanels());
  private readonly _width = signal(typeof window === 'undefined' ? 1280 : window.innerWidth);

  /** True while the interface is tucked away to leave only the map. Not remembered between visits. */
  private readonly _cleanView = signal(false);

  readonly openPanels = this._openPanels.asReadonly();
  readonly cleanView = this._cleanView.asReadonly();
  readonly isMobile = computed(() => this._width() <= MOBILE_MAX_WIDTH);
  readonly canShowTwoPanels = computed(() => this._width() >= TWO_PANEL_MIN_WIDTH);
  readonly maxPanels = computed(() => (this.canShowTwoPanels() ? 2 : 1));

  /**
   * The panels that fit: when there is no room for all, the oldest are hidden. They are always laid out in
   * the order of PANEL_IDS, so a panel keeps its place whatever else is opened or closed.
   */
  readonly visiblePanels = computed(() => {
    const shown = this._openPanels().slice(-this.maxPanels());
    return PANEL_IDS.filter(id => shown.includes(id));
  });

  constructor() {
    // Only as many panels stay open as fit, so closing one never uncovers another that was waiting underneath.
    effect(() => {
      const max = this.maxPanels();
      untracked(() => this._openPanels.update(open => (open.length > max ? open.slice(-max) : open)));
    });

    effect(() => {
      const open = this._openPanels();
      untracked(() => writeStored(STORAGE_KEY, { open }));
    });

    if (typeof window !== 'undefined') {
      window.addEventListener('resize', () => this._width.set(window.innerWidth));
    }
  }

  isOpen(panel: PanelId): boolean {
    return this.visiblePanels().includes(panel);
  }

  toggle(panel: PanelId): void {
    if (this.isOpen(panel)) this.close(panel);
    else this.open(panel);
  }

  open(panel: PanelId): void {
    this._openPanels.update(open => [...open.filter(id => id !== panel), panel].slice(-this.maxPanels()));
  }

  closeAll(): void {
    this._openPanels.set([]);
  }

  /** Hides or brings back the rail, the panels and the legend, leaving the map and its own controls. */
  toggleCleanView(): void {
    this._cleanView.update(clean => !clean);
  }

  close(panel: PanelId): void {
    this._openPanels.update(open => open.filter(id => id !== panel));
  }
}

/** The panels that were open last time, or the studies panel on a first visit. */
function storedPanels(): readonly PanelId[] {
  const { open } = readStored<{ open: unknown }>(STORAGE_KEY);
  if (!Array.isArray(open)) return ['studies'];
  return open.filter((id): id is PanelId => PANEL_IDS.includes(id)).slice(-2);
}
