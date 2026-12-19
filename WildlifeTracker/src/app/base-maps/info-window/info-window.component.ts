import { ChangeDetectionStrategy, Component, Input, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { HlmButton } from '@spartan-ng/helm/button';
import { LayoutStateService } from '../../services/layout-state.service';
import { MapStateService } from '../../services/map-state.service';
import { TaxonInfoService } from '../../external-services/taxon-info.service';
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

        @if (taxa()) {
          <p class="-mt-1"><span class="text-muted-foreground">Taxa:</span> {{ taxa() }}</p>
        }
        @if (study.studyObjective) {
          <div>
            <p class="text-muted-foreground" [class.line-clamp-2]="!expanded()" [class.max-h-44]="expanded()"
              [class.overflow-y-auto]="expanded()">{{ study.studyObjective }}</p>
            @if (study.studyObjective.length > 110) {
              <button type="button" class="mt-0.5 text-xs text-highlight hover:underline" [attr.aria-expanded]="expanded()"
                (click)="expanded.set(!expanded())">{{ expanded() ? 'Show less' : 'Read more' }}</button>
            }
          </div>
        }

        <dl class="grid grid-cols-3 gap-2 text-center">
          <div class="rounded-lg bg-muted px-2 py-1.5"><dd class="text-sm font-medium">{{ study.numberOfIndividuals }}</dd><dt class="text-[11px] text-muted-foreground">Animals</dt></div>
          <div class="rounded-lg bg-muted px-2 py-1.5"><dd class="text-sm font-medium">{{ study.numberOfDeployments }}</dd><dt class="text-[11px] text-muted-foreground">Deployments</dt></div>
          <div class="rounded-lg bg-muted px-2 py-1.5"><dd class="text-sm font-medium">{{ study.numberOfDeployedLocations }}</dd><dt class="text-[11px] text-muted-foreground">Locations</dt></div>
        </dl>

        @if (study.sensorTypeIds) {
          <p><span class="text-muted-foreground">Sensors used:</span> {{ study.sensorTypeIds }}</p>
        }
        <p class="font-mono text-xs text-muted-foreground">{{ study.mainLocationLat }}, {{ study.mainLocationLon }}</p>

        <button hlmBtn size="sm" type="button" class="h-8 w-full" (click)="showAnimals(study)">Show animals</button>
      </div>
    }
  `,
})
export class InfoWindowComponent {
  private readonly layout = inject(LayoutStateService);
  private readonly mapState = inject(MapStateService);

  private readonly taxonInfo = inject(TaxonInfoService);
  protected readonly taxa = signal('');
  protected readonly expanded = signal(false);
  private study?: StudyDTO;

  @Input() set currentStudy(study: StudyDTO | undefined) {
    this.study = study;
    this.taxa.set('');
    const ids = study?.taxonIds;
    if (!ids) return;
    this.taxonInfo.labelTaxa(ids).subscribe(label => {
      // Ignore an answer that arrives after the popup moved on to another study.
      if (this.study === study) this.taxa.set(label);
    });
  }
  get currentStudy(): StudyDTO | undefined {
    return this.study;
  }

  /** Makes this the selected study and opens the Studies panel at its animals. */
  showAnimals(study: StudyDTO): void {
    this.mapState.setCurrentStudy(study);
    this.layout.open('studies');
  }
}
