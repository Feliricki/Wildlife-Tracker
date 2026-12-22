import { Injectable, computed, effect, signal, untracked } from '@angular/core';
import { readStored, writeStored } from './persistence';

/** The panels the rail opens. Studies and Animals are the two halves of one panel, so they share a place in the dock. */
export type PanelId = 'studies' | 'animals' | 'display' | 'map';

/** What takes a place in the dock: the Studies and Animals sections together, or one of the others. */
export type DockId = 'explore' | 'display' | 'map';

/** The two sections of the explore panel, one of them open at a time. */
export type ExploreSection = 'studies' | 'animals';

/** The order the dock is laid out in, however the panels were opened: a panel never changes places because of the order of clicks. */
export const DOCK_IDS: readonly DockId[] = ['explore', 'display', 'map'];

export const PANEL_IDS: readonly PanelId[] = ['studies', 'animals', 'display', 'map'];

/** Where a panel lives in the dock. */
export const dockOf = (panel: PanelId | DockId): DockId => (panel === 'studies' || panel === 'animals' ? 'explore' : panel);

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
   * Open panels, top of the dock first, always in the order of DOCK_IDS. When the dock is full the new panel takes the place of the
   * one used least recently.
   */
  private readonly _openPanels = signal<readonly DockId[]>(stored().open);
  /** Which half of the explore panel is open. */
  private readonly _section = signal<ExploreSection>(stored().section);
  /** Every panel, most recently used last. Decides which one gives way when the dock is full. */
  private recent: DockId[] = [...this._openPanels()];
  private readonly _width = signal(typeof window === 'undefined' ? 1280 : window.innerWidth);

  /** True while the interface is tucked away to leave only the map. Not remembered between visits. */
  private readonly _cleanView = signal(false);

  /** True while the map is shown full screen: the browser's own full screen where it has one, and the panels tucked away either way. */
  private readonly _fullscreen = signal(false);

  private readonly _sheetSnap = signal<number>(1);
  /** Which of SHEET_SNAPS the sheet rests at. */
  readonly sheetFraction = computed(() => SHEET_SNAPS[this._sheetSnap()]);

  readonly openPanels = this._openPanels.asReadonly();
  readonly section = this._section.asReadonly();
  readonly cleanView = this._cleanView.asReadonly();
  readonly fullscreen = this._fullscreen.asReadonly();
  /** The rail, the panels and the hints are out of the way (in clean view, or full screen). The legend stays in full screen. */
  readonly chromeHidden = computed(() => this._cleanView() || this._fullscreen());
  readonly isMobile = computed(() => this._width() <= MOBILE_MAX_WIDTH);
  /** A phone shows one panel as a sheet; anything wider stacks up to two in the dock. */
  readonly maxPanels = computed(() => (this.isMobile() ? 1 : MAX_PANELS));

  /** The open panels, in the order they stack in the dock. */
  readonly visiblePanels = this._openPanels;

  constructor() {
    // Leaving the browser's full screen with Escape (or its own button) leaves ours too.
    if (typeof document !== 'undefined') {
      document.addEventListener('fullscreenchange', () => this._fullscreen.set(document.fullscreenElement !== null));
    }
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
      const section = this._section();
      untracked(() => writeStored(STORAGE_KEY, { open, section }));
    });

    if (typeof window !== 'undefined') {
      window.addEventListener('resize', () => this._width.set(window.innerWidth));
    }
  }

  /** Whether the panel is showing. Studies and Animals each count as open while their half of the explore panel is the open one. */
  isOpen(panel: PanelId | DockId): boolean {
    if (panel === 'studies' || panel === 'animals') return this.visiblePanels().includes('explore') && this._section() === panel;
    return this.visiblePanels().includes(panel);
  }

  toggle(panel: PanelId): void {
    if (this.isOpen(panel)) this.close(panel);
    else this.open(panel);
  }

  /** Where a panel sits in the dock, from the top (0), or -1 when it is closed. */
  slot(panel: DockId): number {
    return this._openPanels().indexOf(panel);
  }

  private leastRecent(among: readonly DockId[]): DockId {
    return this.recent.find(id => among.includes(id)) ?? among[0];
  }

  /** Opens a panel; for Studies or Animals, opens the explore panel at that half. */
  open(panel: PanelId | DockId): void {
    if (panel === 'studies' || panel === 'animals') this._section.set(panel);
    const dock = dockOf(panel);
    if (!this.visiblePanels().includes(dock) && this.visiblePanels().length === 0) this._sheetSnap.set(1);
    this.recent = [...this.recent.filter(id => id !== dock), dock];
    this._openPanels.update(open => {
      if (open.includes(dock)) return open;
      const gone = open.length < this.maxPanels() ? undefined : this.leastRecent(open);
      return DOCK_IDS.filter(id => id === dock || (open.includes(id) && id !== gone));
    });
  }

  /** Opens the other half of the explore panel without moving anything. */
  showSection(section: ExploreSection): void {
    this._section.set(section);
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

  /**
   * Shows only the map and what is drawn over it (legend, time line, controls). Asks the browser for full screen; where it
   * cannot give it (iPhone Safari, an embedding page), the panels are still tucked away.
   */
  async toggleFullscreen(): Promise<void> {
    if (this._fullscreen()) {
      this._fullscreen.set(false);
      if (typeof document !== 'undefined' && document.fullscreenElement) await document.exitFullscreen().catch(() => undefined);
      return;
    }
    this._fullscreen.set(true);
    const root = typeof document === 'undefined' ? null : document.documentElement;
    if (root?.requestFullscreen) await root.requestFullscreen().catch(() => undefined);
  }

  /** Closes a panel. Studies and Animals are one panel, so closing either closes both halves. */
  close(panel: PanelId | DockId): void {
    const dock = dockOf(panel);
    this._openPanels.update(open => open.filter(id => id !== dock));
  }
}

/** What was open last time (earlier versions stored Studies and Animals apart), or the studies half on a first visit. */
function stored(): { open: readonly DockId[]; section: ExploreSection } {
  const { open, section } = readStored<{ open: unknown; section: unknown }>(STORAGE_KEY);
  if (!Array.isArray(open)) return { open: ['explore'], section: 'studies' };
  const ids = open.filter((id): id is string => typeof id === 'string');
  const docks = DOCK_IDS.filter(dock => ids.some(id => dockOf(id as PanelId) === dock)).slice(0, MAX_PANELS);
  const legacy = ids.find(id => id === 'animals' || id === 'studies') as ExploreSection | undefined;
  return { open: docks, section: section === 'animals' || section === 'studies' ? section : legacy ?? 'studies' };
}
