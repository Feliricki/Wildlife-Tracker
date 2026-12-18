import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { of, startWith, switchMap } from 'rxjs';
import { TaxonInfoService } from '../external-services/taxon-info.service';
import { StudyDTO } from '../studies/study';

/**
 * The expanded body of one study in the search list.
 * It is only created when its panel is opened, so the taxon lookups happen on demand.
 */
@Component({
  selector: 'app-study-details',
  imports: [DatePipe, MatButtonModule, MatIconModule, MatTooltipModule],
  templateUrl: './study-details.component.html',
  styleUrl: './study-details.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StudyDetailsComponent {
  private readonly taxonInfo = inject(TaxonInfoService);

  readonly study = input.required<StudyDTO>();
  /** The user wants the map to move to this study. */
  readonly locate = output<void>();
  readonly collapse = output<void>();

  readonly accessedOn = new Date();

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
