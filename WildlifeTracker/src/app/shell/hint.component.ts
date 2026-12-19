import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideLightbulb, lucideX } from '@ng-icons/lucide';
import { HlmButton } from '@spartan-ng/helm/button';
import { HintService } from '../services/hint.service';

/** A small first-time hint that points at the next thing to do. */
@Component({
  selector: 'app-hint',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgIcon, HlmButton],
  viewProviders: [provideIcons({ lucideLightbulb, lucideX })],
  template: `
    @if (hints.current(); as hint) {
      <aside class="flex max-w-xs items-start gap-2.5 rounded-xl border bg-card p-3 text-[13px] shadow-xl shadow-black/25" role="note">
        <ng-icon name="lucideLightbulb" class="tint-studies wt-tint-text mt-0.5 shrink-0" />
        <p class="flex-1">{{ hint.text }}</p>
        <button hlmBtn variant="ghost" size="icon-xs" type="button" aria-label="Dismiss hint" (click)="hints.dismiss(hint.id)">
          <ng-icon name="lucideX" />
        </button>
      </aside>
    }
  `,
})
export class HintComponent {
  protected readonly hints = inject(HintService);
}
