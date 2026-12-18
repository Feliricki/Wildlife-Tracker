import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatAutocompleteModule, MatAutocompleteSelectedEvent } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { catchError, debounceTime, EMPTY, Subject, switchMap } from 'rxjs';
import { MapStateService } from '../services/map-state.service';
import { LayoutStateService } from '../services/layout-state.service';
import { StudyDTO } from '../studies/study';
import { StudyService } from '../studies/study.service';
import { StudyDetailsComponent } from './study-details.component';

const PAGE_SIZE_OPTIONS = [20, 30, 50];
const MAX_SUGGESTIONS = 5;

type SortOrder = 'asc' | 'desc';

/** The list of studies in the left panel: search by name, page through the results, expand one for details. */
@Component({
  selector: 'app-study-search',
  templateUrl: './study-search.component.html',
  styleUrl: './study-search.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    MatAutocompleteModule,
    MatButtonModule,
    MatExpansionModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatPaginatorModule,
    MatProgressSpinnerModule,
    MatTooltipModule,
    StudyDetailsComponent,
  ],
})
export class StudySearchComponent {
  private readonly studyService = inject(StudyService);
  private readonly mapState = inject(MapStateService);
  private readonly ui = inject(LayoutStateService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly destroyRef = inject(DestroyRef);

  readonly isSmallScreen = this.ui.isSmallScreen;
  readonly pageSizeOptions = PAGE_SIZE_OPTIONS;

  readonly query = new FormControl('', { nonNullable: true });

  /** The current page of studies; undefined until the first response arrives. */
  readonly studies = signal<StudyDTO[] | undefined>(undefined);
  readonly totalCount = signal(0);
  readonly pageIndex = signal(0);
  readonly pageSize = signal(PAGE_SIZE_OPTIONS[0]);
  readonly sortOrder = signal<SortOrder>('asc');

  private readonly typedText = toSignal(this.query.valueChanges.pipe(debounceTime(100)), { initialValue: '' });

  /** Names on the current page that start with what has been typed. */
  readonly suggestions = computed(() => {
    const prefix = this.typedText().trim().toLowerCase();
    if (!prefix) return [];
    return (this.studies() ?? [])
      .map(study => study.name)
      .filter(name => name.toLowerCase().startsWith(prefix))
      .slice(0, MAX_SUGGESTIONS);
  });

  private readonly pageRequests = new Subject<{ pageIndex: number; pageSize: number }>();

  constructor() {
    this.pageRequests
      .pipe(
        // A newer request replaces an older one still in flight, so a slow response can't overwrite a fast one.
        switchMap(({ pageIndex, pageSize }) =>
          this.studyService.getStudies(pageIndex, pageSize, 'name', this.sortOrder(), 'name', this.query.value).pipe(
            catchError(() => {
              this.snackBar.open('Could not load the studies.', 'Dismiss', { duration: 5000 });
              this.studies.update(current => current ?? []);
              return EMPTY;
            }),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(result => {
        this.studies.set(result.data);
        this.totalCount.set(result.totalCount);
        this.pageIndex.set(result.pageIndex);
        this.pageSize.set(result.pageSize);
        this.mapState.setStudies(new Map(result.data.map(study => [study.id, study])));
      });

    this.search();
  }

  /** Runs the search from the first page. */
  search(): void {
    this.pageRequests.next({ pageIndex: 0, pageSize: this.pageSize() });
  }

  toggleSortOrder(): void {
    this.sortOrder.update(order => (order === 'asc' ? 'desc' : 'asc'));
    this.search();
  }

  changePage(event: PageEvent): void {
    this.pageRequests.next({ pageIndex: event.pageIndex, pageSize: event.pageSize });
  }

  clear(): void {
    this.query.setValue('');
    this.search();
  }

  selectSuggestion(event: MatAutocompleteSelectedEvent): void {
    this.query.setValue(event.option.value);
    this.search();
  }

  closePanel(): void {
    this.ui.closeLeftPanel();
  }

  panToStudy(studyId: bigint): void {
    this.mapState.setFocusedStudy(studyId);

    const study = this.mapState.studies().get(studyId);
    if (study) {
      this.mapState.setCurrentStudy(study);
      this.ui.openRightPanel();
    }

    if (this.isSmallScreen()) {
      this.ui.closeLeftPanel();
    }
  }
}
