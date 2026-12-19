import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideBird, lucideLayers, lucideList, lucideSlidersHorizontal, lucideX } from '@ng-icons/lucide';
import { HlmButton } from '@spartan-ng/helm/button';
import type { PanelId } from '../services/layout-state.service';
import { PANEL_META } from './panels';

/** The frame every panel shares: a title, a close button and a body that scrolls on its own. */
@Component({
  selector: 'app-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgIcon, HlmButton],
  viewProviders: [provideIcons({ lucideBird, lucideLayers, lucideList, lucideSlidersHorizontal, lucideX })],
  host: { class: 'block h-full min-h-0' },
  template: `
    <section
      class="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border bg-card text-card-foreground shadow-xl shadow-black/25"
      [class]="meta().tint" [attr.aria-label]="title()"
    >
      <header class="flex h-11 shrink-0 items-center justify-between pr-1.5 pl-3">
        <h2 class="flex items-center gap-2 text-sm font-medium">
          <span class="wt-tint grid size-6 place-items-center rounded-md" aria-hidden="true"><ng-icon [name]="meta().icon" class="text-sm" /></span>
          {{ title() }}
        </h2>
        <button hlmBtn variant="ghost" size="icon-sm" type="button" [attr.aria-label]="'Close ' + title()" (click)="closed.emit()">
          <ng-icon name="lucideX" />
        </button>
      </header>
      <div class="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
        <ng-content />
      </div>
    </section>
  `,
})
export class PanelComponent {
  readonly title = input.required<string>();
  /** Which panel this is; it sets the icon and the color of the header. */
  readonly panel = input.required<PanelId>();
  protected readonly meta = computed(() => PANEL_META[this.panel()]);
  readonly closed = output<void>();
}
