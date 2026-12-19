import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideArrowLeft } from '@ng-icons/lucide';
import { HlmButton } from '@spartan-ng/helm/button';

/** The frame of the pages that aren't the map: a way back, a title, and a column of content that scrolls. */
@Component({
  selector: 'app-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, NgIcon, HlmButton],
  viewProviders: [provideIcons({ lucideArrowLeft })],
  template: `
    <div class="fixed inset-0 overflow-y-auto bg-background">
      <div class="mx-auto flex max-w-2xl flex-col gap-6 px-4 py-6">
        <header class="flex items-center gap-2">
          <a hlmBtn variant="ghost" size="icon-sm" routerLink="/" aria-label="Back to the map"><ng-icon name="lucideArrowLeft" /></a>
          <h1 class="text-lg font-medium">{{ title() }}</h1>
        </header>
        <ng-content />
      </div>
    </div>
  `,
})
export class PageComponent {
  readonly title = input.required<string>();
}
