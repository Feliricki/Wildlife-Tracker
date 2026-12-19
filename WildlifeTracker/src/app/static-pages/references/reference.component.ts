import { ChangeDetectionStrategy, Component } from '@angular/core';
import { DatePipe } from '@angular/common';
import { PageComponent } from '../../shell/page.component';

@Component({
  selector: 'app-reference',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, PageComponent],
  template: `
    <app-page title="Acknowledgements">
      <div class="flex flex-col gap-4 leading-relaxed [&_a]:text-highlight [&_a]:underline-offset-2 [&_a:hover]:underline">
        <p>
          This project would not be possible without <a href="https://movebank.org">Movebank.org</a>, and its
          many contributors. Consider supporting the official
          <a href="https://www.icarus.mpg.de/29143/animal-tracker-app">Animal Tracker App</a> if you're on a mobile device.
        </p>

        <h2 class="mt-2 text-base font-medium">Credits</h2>
        <p>
          <a href="https://www.flaticon.com/free-icons/location" title="location icons">Location icons created by IconMarketPK
            - Flaticon</a>
        </p>

        <p class="text-muted-foreground italic">
          Wikelski M, Davidson SC, Kays R. {{ currentYear }}. Movebank: archive, analysis and sharing of animal
          movement data. Hosted by the Max Planck Institute of Animal Behavior. www.movebank.org, accessed on
          {{ currentDate | date: 'full' }}.
        </p>

        <p class="text-muted-foreground italic">
          Kays R, Davidson SC, Berger M, Bohrer G, Fiedler W, Flack A, Hirt J, Hahn C, Gauggel D, Russell B, et al. 2022.
          The Movebank system for studying global animal movement and demography. Methods Ecol Evol. 13(2):419-431.
          <a href="https://doi.org/10.1111/2041-210X.13767">https://doi.org/10.1111/2041-210X.13767</a>
        </p>
      </div>
    </app-page>
  `,
})
export class ReferenceComponent {
  readonly currentDate = new Date();
  readonly currentYear = this.currentDate.getFullYear();
}
