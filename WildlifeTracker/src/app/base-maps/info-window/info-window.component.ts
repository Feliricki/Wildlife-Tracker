import { ChangeDetectionStrategy, Component, Input, inject } from '@angular/core';
import { DatePipe } from '@angular/common';
import { HlmButton } from '@spartan-ng/helm/button';
import { LayoutStateService } from '../../services/layout-state.service';
import { MapStateService } from '../../services/map-state.service';
import { StudyDTO } from '../../studies/study';

// The popup shown when a study marker is clicked.
// This component is registered as a custom element in app.component, since Mapbox popups take plain DOM.
@Component({
  selector: 'app-info-window',
  changeDetection: ChangeDetectionStrategy.Default,
  imports: [DatePipe, HlmButton],
  template: `
    @if (currentStudy; as study) {
      <div class="flex w-72 flex-col gap-3 p-3 text-[13px]">
        <div>
          <h3 class="leading-snug font-medium">{{ study.name }}</h3>
          @if (study.timestampFirstDeployedLocation && study.timestampLastDeployedLocation) {
            <p class="mt-0.5 text-xs text-muted-foreground">
              {{ study.timestampFirstDeployedLocation | date: 'MMM y' }} to {{ study.timestampLastDeployedLocation | date: 'MMM y' }}
            </p>
          }
        </div>

        <dl class="grid grid-cols-3 gap-2 text-center">
          <div class="rounded-lg bg-muted px-2 py-1.5"><dd class="text-sm font-medium">{{ study.numberOfIndividuals }}</dd><dt class="text-[11px] text-muted-foreground">Animals</dt></div>
          <div class="rounded-lg bg-muted px-2 py-1.5"><dd class="text-sm font-medium">{{ study.numberOfDeployments }}</dd><dt class="text-[11px] text-muted-foreground">Deployments</dt></div>
          <div class="rounded-lg bg-muted px-2 py-1.5"><dd class="text-sm font-medium">{{ study.numberOfDeployedLocations }}</dd><dt class="text-[11px] text-muted-foreground">Locations</dt></div>
        </dl>

        <p class="font-mono text-xs text-muted-foreground">{{ study.mainLocationLat }}, {{ study.mainLocationLon }}</p>

        <button hlmBtn size="sm" type="button" class="h-8 w-full" (click)="showAnimals(study)">Show animals</button>
      </div>
    }
  `,
})
export class InfoWindowComponent {
  private readonly layout = inject(LayoutStateService);
  private readonly mapState = inject(MapStateService);

  @Input() currentStudy?: StudyDTO;

  /** Makes this the selected study and opens the Studies panel at its animals. */
  showAnimals(study: StudyDTO): void {
    this.mapState.setCurrentStudy(study);
    this.layout.open('studies');
  }
}
