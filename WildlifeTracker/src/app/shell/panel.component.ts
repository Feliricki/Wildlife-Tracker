import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideX } from '@ng-icons/lucide';
import { HlmButton } from '@spartan-ng/helm/button';

/** The frame every panel shares: a title, a close button and a body that scrolls on its own. */
@Component({
  selector: 'app-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgIcon, HlmButton],
  viewProviders: [provideIcons({ lucideX })],
  host: { class: 'block h-full min-h-0' },
  template: `
    <section
      class="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border bg-card text-card-foreground shadow-xl shadow-black/25"
      [attr.aria-label]="title()"
    >
      <header class="flex h-11 shrink-0 items-center justify-between pr-1.5 pl-3">
        <h2 class="text-sm font-medium">{{ title() }}</h2>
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
  readonly closed = output<void>();
}
