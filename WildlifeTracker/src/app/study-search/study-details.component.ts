import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideChevronDown, lucideChevronUp, lucideCrosshair } from '@ng-icons/lucide';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmTooltip } from '@spartan-ng/helm/tooltip';
import { of, startWith, switchMap } from 'rxjs';
import { TaxonInfoService } from '../external-services/taxon-info.service';
import { StudyDTO } from '../studies/study';

/**
 * The expanded body of one study in the search list.
 * It is only created when its row is opened, so the taxon lookups happen on demand.
 */
@Component({
  selector: 'app-study-details',
  imports: [DatePipe, NgIcon, HlmButton, HlmTooltip],
  viewProviders: [provideIcons({ lucideChevronDown, lucideChevronUp, lucideCrosshair })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let s = study();
    <div class="flex flex-col gap-3 px-1.5 pb-3 text-[13px]">
      <div class="flex items-center gap-2">
        <button hlmBtn size="sm" type="button" class="h-7 flex-1" [variant]="selected() ? 'secondary' : 'default'" (click)="choose.emit()">
          {{ selected() ? 'Selected: pick animals above' : 'Show animals' }}
        </button>
        <button hlmBtn variant="outline" size="icon-sm" type="button" hlmTooltip="Pan to study location"
          aria-label="Pan to study location" (click)="locate.emit()">
          <ng-icon name="lucideCrosshair" />
        </button>
      </div>

      <dl class="grid grid-cols-3 gap-2 text-center">
        <div class="rounded-lg bg-muted px-2 py-1.5"><dd class="text-sm font-medium">{{ s.numberOfIndividuals }}</dd><dt class="text-[11px] text-muted-foreground">Animals</dt></div>
        <div class="rounded-lg bg-muted px-2 py-1.5"><dd class="text-sm font-medium">{{ s.numberOfDeployments }}</dd><dt class="text-[11px] text-muted-foreground">Deployments</dt></div>
        <div class="rounded-lg bg-muted px-2 py-1.5"><dd class="text-sm font-medium">{{ s.numberOfTags }}</dd><dt class="text-[11px] text-muted-foreground">Sensors</dt></div>
      </dl>

      @if (s.timestampFirstDeployedLocation && s.timestampLastDeployedLocation) {
        <p class="text-xs text-muted-foreground">
          {{ s.timestampFirstDeployedLocation | date: 'mediumDate' }} to {{ s.timestampLastDeployedLocation | date: 'mediumDate' }}
          · {{ s.numberOfDeployedLocations }} locations
        </p>
      }

      @if (taxa()) {
        <p><span class="text-muted-foreground">Taxa:</span> {{ taxa() }}</p>
      }
      @if (s.sensorTypeIds) {
        <p><span class="text-muted-foreground">Sensors used:</span> {{ s.sensorTypeIds }}</p>
      }

      <button type="button" class="flex items-center gap-1 self-start text-xs text-highlight hover:underline"
        [attr.aria-expanded]="showMore()" (click)="showMore.set(!showMore())">
        {{ showMore() ? 'Hide details' : 'Details' }}
        <ng-icon [name]="showMore() ? 'lucideChevronUp' : 'lucideChevronDown'" class="size-3.5" />
      </button>

      @if (showMore()) {
        @if (s.studyObjective) {
          <div><h4 class="mb-0.5 text-xs font-medium text-muted-foreground">Objective</h4><p>{{ s.studyObjective }}</p></div>
        }
        @if (s.grantsUsed) {
          <div><h4 class="mb-0.5 text-xs font-medium text-muted-foreground">Supported by</h4><p>{{ s.grantsUsed }}</p></div>
        }

        <div>
          <h4 class="mb-0.5 text-xs font-medium text-muted-foreground">Acknowledgements</h4>
          @if (s.citation) {
            <p>{{ s.citation }}</p>
          }
          <p class="mt-1 text-xs text-muted-foreground italic">
            This study was accessed from Movebank.org ("{{ s.name }}", study ID {{ s.id }}) on {{ accessedOn | date: 'full' }}
          </p>
        </div>

        @if (wikipediaLinks().length > 0) {
          <div class="flex flex-col gap-0.5">
            <h4 class="text-xs font-medium text-muted-foreground">Links</h4>
            @for (link of wikipediaLinks(); track link.link) {
              <a class="truncate text-highlight hover:underline" [href]="link.link" target="_blank" rel="noopener">{{ link.link }}</a>
            }
          </div>
        }
      }
    </div>
  `,
})
export class StudyDetailsComponent {
  private readonly taxonInfo = inject(TaxonInfoService);

  readonly study = input.required<StudyDTO>();
  /** True when this is the study whose animals are being picked. */
  readonly selected = input(false);
  /** The user wants to pick animals of this study. */
  readonly choose = output<void>();
  /** The user wants the map to move to this study. */
  readonly locate = output<void>();

  readonly accessedOn = new Date();
  protected readonly showMore = signal(false);

  /** Scientific names first, then with common names once ENA has answered. */
  protected readonly taxa = toSignal(
    toObservable(this.study).pipe(
      switchMap(({ taxonIds }) =>
        taxonIds ? this.taxonInfo.labelTaxa(taxonIds).pipe(startWith(taxonIds)) : of(''),
      ),
    ),
    { initialValue: '' },
  );

  protected readonly wikipediaLinks = toSignal(
    toObservable(this.study).pipe(
      switchMap(({ taxonIds }) => (taxonIds ? this.taxonInfo.wikipediaLinks(taxonIds) : of([]))),
    ),
    { initialValue: [] },
  );
}
