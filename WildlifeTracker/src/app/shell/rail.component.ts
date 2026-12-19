import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideBird, lucideCircleUser, lucideExternalLink, lucideInfo, lucideLayers, lucideList, lucideMoon, lucideSlidersHorizontal, lucideSun,
} from '@ng-icons/lucide';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmTooltip } from '@spartan-ng/helm/tooltip';
import { AuthService } from '../auth/auth.service';
import { MapStateService } from '../services/map-state.service';
import { LayoutStateService, PanelId } from '../services/layout-state.service';
import { ThemeService } from '../services/theme.service';

interface RailItem {
  panel: PanelId;
  label: string;
  icon: string;
  /** The key that toggles the panel. */
  key: string;
}

const ITEMS: readonly RailItem[] = [
  { panel: 'studies', label: 'Studies', icon: 'lucideList', key: 'S' },
  { panel: 'animals', label: 'Animals', icon: 'lucideBird', key: 'A' },
  { panel: 'display', label: 'Track style', icon: 'lucideSlidersHorizontal', key: 'T' },
  { panel: 'map', label: 'Map & theme', icon: 'lucideLayers', key: 'M' },
];

/** The icon rail that opens panels. On a phone it lies along the bottom edge instead. */
@Component({
  selector: 'app-rail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgIcon, HlmButton, HlmTooltip],
  viewProviders: [
    provideIcons({ lucideBird, lucideCircleUser, lucideExternalLink, lucideInfo, lucideLayers, lucideList, lucideMoon, lucideSlidersHorizontal, lucideSun }),
  ],
  template: `
    <nav
      aria-label="Main"
      class="flex items-center gap-1 rounded-xl border bg-card p-1.5 shadow-xl shadow-black/25"
      [class]="layout.isMobile() ? 'flex-row justify-around' : 'h-full flex-col'"
    >
      @for (item of items; track item.panel) {
        <button hlmBtn variant="ghost" size="icon-sm" type="button"
          [hlmTooltip]="item.label + ' (' + item.key + ')'" position="right" [attr.aria-keyshortcuts]="item.key"
          [attr.aria-label]="item.label" [attr.aria-pressed]="layout.isOpen(item.panel)"
          [class.bg-accent]="layout.isOpen(item.panel)" [class.text-highlight]="layout.isOpen(item.panel)"
          (click)="layout.toggle(item.panel)">
          <span class="relative inline-flex">
            <ng-icon [name]="item.icon" />
            @if (needsAttention(item.panel)) {
              <span class="absolute -top-1 -right-1 size-2 rounded-full bg-highlight ring-2 ring-card" aria-hidden="true"></span>
            }
          </span>
          @if (needsAttention(item.panel)) {
            <span class="sr-only">{{ attentionLabel(item.panel) }}</span>
          }
        </button>
      }

      @if (!layout.isMobile()) {
        <span class="flex-1"></span>
      }

      <button hlmBtn variant="ghost" size="icon-sm" type="button" hlmTooltip="About and acknowledgements" position="right"
        aria-label="About and acknowledgements" (click)="goTo('/references')">
        <ng-icon name="lucideInfo" />
      </button>
      <a hlmBtn variant="ghost" size="icon-sm" hlmTooltip="Source on GitHub" position="right" aria-label="Source on GitHub"
        href="https://github.com/Feliricki/Wildlife-Tracker" target="_blank" rel="noopener">
        <ng-icon name="lucideExternalLink" />
      </a>
      <button hlmBtn variant="ghost" size="icon-sm" type="button" [hlmTooltip]="darkNow() ? 'Switch to light theme' : 'Switch to dark theme'"
        position="right" [attr.aria-label]="darkNow() ? 'Switch to light theme' : 'Switch to dark theme'" (click)="flipTheme()">
        <ng-icon [name]="darkNow() ? 'lucideSun' : 'lucideMoon'" />
      </button>
      <button hlmBtn variant="ghost" size="icon-sm" type="button" [hlmTooltip]="isAdmin() ? 'Admin page' : 'Log in'" position="right"
        [attr.aria-label]="isAdmin() ? 'Admin page' : 'Log in'" (click)="goTo(isAdmin() ? '/admin-page' : '/login')">
        <ng-icon name="lucideCircleUser" />
      </button>
    </nav>
  `,
})
export class RailComponent {
  protected readonly layout = inject(LayoutStateService);
  private readonly theme = inject(ThemeService);
  private readonly router = inject(Router);

  private readonly mapState = inject(MapStateService);

  protected readonly items = ITEMS;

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
  }

  protected goTo(path: string): void {
    this.router.navigate([path]);
  }
}
