import { ChangeDetectionStrategy, Component, ElementRef, HostListener, computed, effect, inject, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCircleUser, lucideEllipsis, lucidePanelLeftClose, lucideExternalLink, lucideInfo, lucideLogIn, lucideMoon, lucideShieldCheck, lucideSun } from '@ng-icons/lucide';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmTooltip } from '@spartan-ng/helm/tooltip';
import { AuthService } from '../auth/auth.service';
import { MapStateService } from '../services/map-state.service';
import { PANEL_ICONS, PANEL_META } from './panels';
import { LayoutStateService, PanelId } from '../services/layout-state.service';
import { ThemeService } from '../services/theme.service';

const ITEMS: readonly PanelId[] = ['studies', 'animals', 'display', 'map'];
const GITHUB_URL = 'https://github.com/Feliricki/Wildlife-Tracker';

/**
 * The icon rail that opens panels. On a phone it lies along the bottom edge instead.
 * Everything that isn't a panel (about, source, theme, account) sits behind one menu button to keep the rail short.
 */
@Component({
  selector: 'app-rail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgIcon, HlmButton, HlmTooltip],
  viewProviders: [
    provideIcons({ ...PANEL_ICONS, lucideCircleUser, lucideEllipsis, lucidePanelLeftClose, lucideExternalLink, lucideInfo, lucideLogIn, lucideMoon, lucideShieldCheck, lucideSun }),
  ],
  template: `
    <nav
      aria-label="Main"
      class="flex items-center gap-1 rounded-xl border bg-card p-1.5 shadow-xl shadow-black/25"
      [class]="layout.isMobile() ? 'flex-row justify-around' : 'h-full flex-col'"
    >
      @for (panel of items; track panel) {
        <button hlmBtn variant="ghost" size="icon-sm" type="button" [class]="meta[panel].tint"
          [hlmTooltip]="meta[panel].label + ' (' + meta[panel].key + ')'" [position]="layout.isMobile() ? 'top' : 'right'" [attr.aria-keyshortcuts]="meta[panel].key"
          [attr.aria-label]="meta[panel].label" [attr.aria-pressed]="layout.isOpen(panel)"
          [class.wt-tint]="layout.isOpen(panel)" [class.wt-tint-text]="!layout.isOpen(panel)" [class.opacity-80]="!layout.isOpen(panel)"
          (click)="layout.toggle(panel)">
          <span class="relative inline-flex">
            <ng-icon [name]="meta[panel].icon" />
            @if (needsAttention(panel)) {
              <span class="absolute -top-1 -right-1 size-2 rounded-full ring-2 ring-card" aria-hidden="true"
                style="background: var(--tint)"></span>
            }
          </span>
          @if (needsAttention(panel)) {
            <span class="sr-only">{{ attentionLabel(panel) }}</span>
          }
        </button>
      }

      @if (!layout.isMobile()) {
        <span class="flex-1"></span>
      }

      @if (!layout.isMobile() && layout.visiblePanels().length > 0) {
        <button hlmBtn variant="ghost" size="icon-sm" type="button" hlmTooltip="Close all panels (Esc)" position="right"
          aria-label="Close all panels" aria-keyshortcuts="Escape" (click)="layout.closeAll()">
          <ng-icon name="lucidePanelLeftClose" />
        </button>
      }

      <div class="relative">
        <button hlmBtn variant="ghost" size="icon-sm" type="button" aria-label="Menu" aria-haspopup="menu"
          [attr.aria-expanded]="menuOpen()" [class.bg-accent]="menuOpen()" (click)="menuOpen.set(!menuOpen())">
          <ng-icon name="lucideEllipsis" />
        </button>
        @if (menuOpen()) {
          <div role="menu" aria-label="Menu"
            class="absolute z-30 w-56 rounded-xl border bg-card p-1 text-[13px] shadow-xl shadow-black/25"
            [class]="layout.isMobile() ? 'right-0 bottom-full mb-2' : 'bottom-0 left-full ml-2'">
            <button role="menuitem" type="button" class="wt-menu-item" (click)="go(isAdmin() ? '/admin-page' : '/login')">
              <ng-icon [name]="isAdmin() ? 'lucideShieldCheck' : 'lucideLogIn'" />
              {{ isAdmin() ? 'Admin page' : 'Log in' }}
            </button>
            <button role="menuitem" type="button" class="wt-menu-item" (click)="flipTheme()">
              <ng-icon [name]="darkNow() ? 'lucideSun' : 'lucideMoon'" />
              {{ darkNow() ? 'Light theme' : 'Dark theme' }}
            </button>
            <div class="my-1 h-px bg-border" role="separator"></div>
            <button role="menuitem" type="button" class="wt-menu-item" (click)="go('/references')">
              <ng-icon name="lucideInfo" /> About and acknowledgements
            </button>
            <a role="menuitem" class="wt-menu-item" [href]="githubUrl" target="_blank" rel="noopener" (click)="menuOpen.set(false)">
              <ng-icon name="lucideExternalLink" /> Source on GitHub
            </a>
          </div>
        }
      </div>
    </nav>
  `,
})
export class RailComponent {
  protected readonly layout = inject(LayoutStateService);
  private readonly theme = inject(ThemeService);
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  private readonly mapState = inject(MapStateService);

  protected readonly items = ITEMS;
  protected readonly meta = PANEL_META;
  protected readonly githubUrl = GITHUB_URL;
  protected readonly menuOpen = signal(false);

  /** True from the moment events appear until the Track style panel has been opened. */
  private readonly styleUnseen = signal(false);

  constructor() {
    let hadEvents = false;
    effect(() => {
      const hasEvents = this.mapState.eventSummary() !== null;
      const open = this.layout.isOpen('display');
      untracked(() => {
        if (hasEvents && !hadEvents) this.styleUnseen.set(!open);
        if (open || !hasEvents) this.styleUnseen.set(false);
        hadEvents = hasEvents;
      });
    });
  }

  @HostListener('document:pointerdown', ['$event'])
  protected onPointerDown(event: Event): void {
    if (this.menuOpen() && !this.host.nativeElement.contains(event.target as Node)) this.menuOpen.set(false);
  }

  /** Escape closes the menu if it is open, and otherwise all the panels. It leaves alone any Escape meant for a field or a popup. */
  @HostListener('document:keydown.escape', ['$event'])
  protected onEscape(event: Event): void {
    if (this.menuOpen()) {
      this.menuOpen.set(false);
      return;
    }
    const target = event.target as HTMLElement | null;
    if (event.defaultPrevented || target?.closest('input, textarea, select, [contenteditable="true"], [role="dialog"]')) return;
    this.layout.closeAll();
  }

  /** A dot on a rail icon: a study is waiting in Animals, or the new tracks can be restyled. */
  protected needsAttention(panel: PanelId): boolean {
    if (panel === 'animals') return this.mapState.currentStudy() !== null && !this.layout.isOpen('animals');
    if (panel === 'display') return this.styleUnseen();
    return false;
  }

  protected attentionLabel(panel: PanelId): string {
    return panel === 'animals' ? '(a study is selected)' : '(new tracks to style)';
  }
  protected readonly isAdmin = inject(AuthService).isAdmin;
  protected readonly darkNow = computed(() => this.theme.resolved() === 'dark');

  protected flipTheme(): void {
    this.theme.set(this.darkNow() ? 'light' : 'dark');
    this.menuOpen.set(false);
  }

  protected go(path: string): void {
    this.menuOpen.set(false);
    this.router.navigate([path]);
  }
}
