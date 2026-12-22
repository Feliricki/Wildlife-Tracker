import { Injectable, computed, effect, signal, untracked } from '@angular/core';
import { readStored, writeStored } from './persistence';

/** The panels the rail opens. */
export type PanelId = 'studies' | 'animals' | 'display' | 'map';

/** The order the panels are laid out in, however they were opened. */
export const PANEL_IDS: readonly PanelId[] = ['studies', 'animals', 'display', 'map'];

/** The most panels open at once: they stack in one dock, so any width above a phone has room for two. */
export const MAX_PANELS = 2;
/** Below this width the rail becomes a bottom bar and panels become sheets. */
export const MOBILE_MAX_WIDTH = 767;

/** How tall the phone's bottom sheet is, as a share of the screen: just its header, half, or nearly all. */
export const SHEET_SNAPS = [0.16, 0.5, 0.88] as const;

const STORAGE_KEY = 'wt.layout';

/**
 * Which panels are open and how big the screen is.
 *
 * Wide screens can show two panels at once, the newest next to the older one.
 * Narrower screens show one, and phones show it as a bottom sheet.
 */
@Injectable({ providedIn: 'root' })
export class LayoutStateService {
  /**
   * Open panels, top of the dock first. A panel keeps its place until it is closed: opening another one never moves it, and when
   * the dock is full the new panel takes the place of the one used least recently.
   */
  private readonly _openPanels = signal<readonly PanelId[]>(storedPanels());
  /** Every panel, most recently used last. Decides which one gives way when the dock is full. */
  private recent: PanelId[] = [...this._openPanels()];
  private readonly _width = signal(typeof window === 'undefined' ? 1280 : window.innerWidth);

  /** True while the interface is tucked away to leave only the map. Not remembered between visits. */
  private readonly _cleanView = signal(false);

  private readonly _sheetSnap = signal<number>(1);
  /** Which of SHEET_SNAPS the sheet rests at. */
  readonly sheetFraction = computed(() => SHEET_SNAPS[this._sheetSnap()]);

  readonly openPanels = this._openPanels.asReadonly();
  readonly cleanView = this._cleanView.asReadonly();
  readonly isMobile = computed(() => this._width() <= MOBILE_MAX_WIDTH);
  /** A phone shows one panel as a sheet; anything wider stacks up to two in the dock. */
  readonly maxPanels = computed(() => (this.isMobile() ? 1 : MAX_PANELS));

  /** The open panels, in the order they stack in the dock. */
  readonly visiblePanels = this._openPanels;

  constructor() {
    // Only as many panels stay open as fit, so closing one never uncovers another that was waiting underneath.
    effect(() => {
      const max = this.maxPanels();
      untracked(() => this._openPanels.update(open => {
        let kept = open;
        while (kept.length > max) kept = kept.filter(id => id !== this.leastRecent(kept));
        return kept;
      }));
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

  /** Where a panel sits in the dock, from the top (0), or -1 when it is closed. */
  slot(panel: PanelId): number {
    return this._openPanels().indexOf(panel);
  }

  private leastRecent(among: readonly PanelId[]): PanelId {
    return this.recent.find(id => among.includes(id)) ?? among[0];
  }

  open(panel: PanelId): void {
    if (!this.isOpen(panel) && this.visiblePanels().length === 0) this._sheetSnap.set(1);
    this.recent = [...this.recent.filter(id => id !== panel), panel];
    this._openPanels.update(open => {
      if (open.includes(panel)) return open;
      if (open.length < this.maxPanels()) return [...open, panel];
      // Full: the new panel takes the seat of the one used least recently, so nothing else moves.
      const gone = this.leastRecent(open);
      return open.map(id => (id === gone ? panel : id));
    });
  }

  /** Moves the sheet one size up or down; a tap (`wrap`) goes round, from the largest back to the smallest. */
  stepSheet(direction: 1 | -1, wrap = false): void {
    const next = this._sheetSnap() + direction;
    if (next >= SHEET_SNAPS.length) this._sheetSnap.set(wrap ? 0 : SHEET_SNAPS.length - 1);
    else this._sheetSnap.set(Math.max(0, next));
  }

  /** Rests the sheet at the size nearest to what the finger left it at; let go below the smallest and the panel closes. */
  snapSheetTo(fraction: number): void {
    if (fraction < SHEET_SNAPS[0] * 0.6) {
      this.closeAll();
      this._sheetSnap.set(1);
      return;
    }
    let best = 0;
    SHEET_SNAPS.forEach((snap, i) => {
      if (Math.abs(snap - fraction) < Math.abs(SHEET_SNAPS[best] - fraction)) best = i;
    });
    this._sheetSnap.set(best);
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
  return open.filter((id): id is PanelId => PANEL_IDS.includes(id)).slice(0, MAX_PANELS);
}
