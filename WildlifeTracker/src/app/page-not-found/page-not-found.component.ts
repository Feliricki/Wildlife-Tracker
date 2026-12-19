import { Component, ChangeDetectionStrategy } from '@angular/core';
import { RouterLink } from '@angular/router';
import { HlmButton } from '@spartan-ng/helm/button';
import { PageComponent } from '../shell/page.component';

@Component({
  selector: 'app-page-not-found',
  imports: [PageComponent, RouterLink, HlmButton],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <app-page title="Page not found">
      <p class="text-muted-foreground">That page doesn't exist. It may have moved, or the address may have a typo.</p>
      <div><a hlmBtn variant="outline" routerLink="/">Back to the map</a></div>
    </app-page>
  `,
})
export class PageNotFoundComponent {}
