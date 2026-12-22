import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { LoadFailure, describeLoadError } from '../shared/load-errors';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideArrowDownAZ, lucideArrowUpAZ, lucideChevronLeft, lucideChevronRight, lucideChevronDown, lucideSearch, lucideSlidersHorizontal, lucideX,
} from '@ng-icons/lucide';
import { toast } from '@spartan-ng/brain/sonner';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmInput } from '@spartan-ng/helm/input';
import { HlmSpinner } from '@spartan-ng/helm/spinner';
import { HlmTooltip } from '@spartan-ng/helm/tooltip';
import { HttpErrorResponse } from '@angular/common/http';
import { catchError, debounceTime, EMPTY, first, of, Subject, switchMap, tap } from 'rxjs';
import { readStored, writeStored } from '../services/persistence';
import { LayoutStateService } from '../services/layout-state.service';
import { MapStateService } from '../services/map-state.service';
import { StudyDTO } from '../studies/study';
import { cachePage, pageKey, readPage, savedAgo } from '../studies/study-cache';
import { StudyFacets, StudyService } from '../studies/study.service';
import { StudyDetailsComponent } from './study-details.component';
import { MIN_QUERY_LENGTH, Suggestion, buildSuggestionIndex, suggest } from './study-suggestions';

const PAGE_SIZE_OPTIONS = [20, 30, 50];
const MAX_SUGGESTIONS = 6;
const MAX_SPECIES_SUGGESTIONS = 3;

interface Entry extends Suggestion {
  kind: 'study' | 'species';
}

type SortOrder = 'asc' | 'desc';

const STORAGE_KEY = 'wt.studies';

interface Stored {
  pageSize?: number;
  sortOrder?: SortOrder;
}

/** The list of studies: search by name, page through the results, expand one for details. */
@Component({
  selector: 'app-study-search',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, NgIcon, HlmButton, HlmInput, HlmSpinner, HlmTooltip, StudyDetailsComponent, FormsModule],
  viewProviders: [
    provideIcons({ lucideArrowDownAZ, lucideArrowUpAZ, lucideChevronLeft, lucideChevronRight, lucideChevronDown, lucideSearch, lucideSlidersHorizontal, lucideX }),
  ],
  template: `
    <form class="flex items-center gap-1.5" role="search" (ngSubmit)="search()">
      <div class="relative flex-1">
        <ng-icon name="lucideSearch" class="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted-foreground" />
        <input hlmInput class="h-8 pr-8 pl-8 text-[13px] [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-cancel-button]:appearance-none" type="search" autocomplete="on" placeholder="Search studies"
          aria-label="Search studies" role="combobox" aria-autocomplete="list" [attr.aria-expanded]="open()" aria-controls="study-suggestions"
          [attr.aria-activedescendant]="active() >= 0 ? 'study-suggestion-' + active() : null"
          [formControl]="query" (focus)="focused.set(true)" (blur)="closeSuggestions()" (keydown)="onKey($event)" />
        @if (query.value) {
          <button hlmBtn variant="ghost" size="icon-xs" type="button" class="absolute top-1/2 right-1 -translate-y-1/2"
            aria-label="Clear search" (mousedown)="$event.preventDefault()" (click)="clear()">
            <ng-icon name="lucideX" />
          </button>
        }
        @if (open()) {
          <ul id="study-suggestions" role="listbox" class="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-lg border bg-popover p-1 shadow-lg" aria-label="Suggestions">
            @for (item of entries(); track item.kind + item.name; let i = $index) {
              <li role="option" [id]="'study-suggestion-' + i" [attr.aria-selected]="i === active()">
                <button type="button" class="flex w-full items-baseline gap-1.5 rounded-md px-2 py-1.5 text-left hover:bg-accent" [class.bg-accent]="i === active()"
                  tabindex="-1" (mousedown)="$event.preventDefault()" (mouseenter)="active.set(i)" (click)="selectEntry(item)">
                  <span class="min-w-0 flex-1 truncate" [class.italic]="item.kind === 'species'">{{ item.name.slice(0, item.start) }}<mark class="rounded-sm bg-primary/25 text-inherit">{{ item.name.slice(item.start, item.start + item.length) }}</mark>{{ item.name.slice(item.start + item.length) }}</span>
                  @if (item.kind === 'species') { <span class="shrink-0 text-[11px] text-muted-foreground">species</span> }
                </button>
              </li>
            }
          </ul>
        }
      </div>
      <button hlmBtn variant="ghost" size="icon-sm" type="button" class="relative" (click)="filtersOpen.set(!filtersOpen())"
        [attr.aria-expanded]="filtersOpen()" aria-controls="study-filters" [attr.aria-label]="filterCount() > 0 ? 'Filters, ' + filterCount() + ' on' : 'Filters'">
        <ng-icon name="lucideSlidersHorizontal" />
        @if (filterCount() > 0) { <span class="absolute top-0.5 right-0.5 size-1.5 rounded-full bg-primary"></span> }
      </button>
      <button hlmBtn variant="ghost" size="icon-sm" type="button" (click)="toggleSortOrder()"
        [hlmTooltip]="sortOrder() === 'asc' ? 'Sorted A to Z' : 'Sorted Z to A'"
        [attr.aria-label]="sortOrder() === 'asc' ? 'Sorted A to Z. Sort Z to A' : 'Sorted Z to A. Sort A to Z'">
        <ng-icon [name]="sortOrder() === 'asc' ? 'lucideArrowDownAZ' : 'lucideArrowUpAZ'" />
      </button>
    </form>

    @if (filtersOpen() || filterCount() > 0) {
      <div id="study-filters" class="mt-2 grid grid-cols-2 gap-2" role="group" aria-label="Filter studies">
        <div class="flex flex-col gap-1">
          <label class="wt-field-label" for="filter-taxon">Species</label>
          <input id="filter-taxon" hlmInput class="h-8 text-[13px]" type="text" list="taxa" placeholder="Any species" autocomplete="off"
            [value]="taxon()" (change)="setTaxon($any($event.target).value)" (keydown.enter)="setTaxon($any($event.target).value)" />
          <datalist id="taxa">
            @for (item of facets()?.taxa ?? []; track item.name) { <option [value]="item.name">{{ item.studies }} studies</option> }
          </datalist>
        </div>
        <div class="flex flex-col gap-1">
          <label class="wt-field-label" for="filter-sensor">Sensor</label>
          <select id="filter-sensor" class="wt-select" (change)="setSensor($any($event.target).value)">
            <option value="" [selected]="sensor() === ''">Any sensor</option>
            @for (item of facets()?.sensors ?? []; track item.name) {
              <option [value]="item.name" [selected]="sensor() === item.name">{{ item.name }} ({{ item.studies }})</option>
            }
          </select>
        </div>
        @if (filterCount() > 0) {
          <button hlmBtn variant="ghost" size="sm" type="button" class="col-span-2 h-6 justify-self-start px-1.5 text-xs" (click)="clearFilters()">Clear filters</button>
        }
      </div>
    }

    @if (savedAt(); as at) {
      <p class="mt-2 flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-xs" role="status">
        <span class="flex-1">The server could not be reached, so this is the list as it was {{ ago(at) }}. It may be out of date.</span>
        <button hlmBtn variant="outline" size="sm" type="button" class="h-6 shrink-0 px-2 text-xs" (click)="search()">Try again</button>
      </p>
    }

    @if (studies(); as list) {
      <ul class="mt-2 flex flex-col">
        @if (list.length > 0) {
          <li class="flex justify-between px-1.5 pb-1 text-[11px] text-muted-foreground" aria-hidden="true">
            <span>Study</span><span>Animals</span>
          </li>
        }
        @for (study of list; track study.id) {
          <li class="border-b last:border-b-0">
            <button type="button" class="flex w-full items-center gap-2 rounded-md px-1.5 py-2 text-left hover:bg-accent/60"
              [attr.aria-expanded]="expandedId() === study.id" (click)="toggleExpanded(study)">
              <ng-icon name="lucideChevronRight" class="inline-block shrink-0 text-muted-foreground transition-transform"
                [class.rotate-90]="expandedId() === study.id" />
              <span class="tint-studies min-w-0 flex-1 truncate" [class.wt-tint-text]="currentStudyId() === study.id"
                [class.font-medium]="currentStudyId() === study.id">{{ study.name }}</span>
              <span class="shrink-0 text-xs text-muted-foreground">{{ study.numberOfIndividuals }}</span>
            </button>
            @if (expandedId() === study.id) {
              <app-study-details [study]="study" [selected]="currentStudyId() === study.id"
                (choose)="selectStudy(study)" (locate)="panToStudy(study.id)" />
            }
          </li>
        } @empty {
          @if (loadFailed()) {
            <li class="flex flex-col items-center gap-2 py-6 text-center text-xs text-destructive" role="alert">
              <span>{{ failure()?.message }}</span>
              @if (failure()?.retryable) {
                <button hlmBtn variant="outline" size="sm" type="button" class="h-7" (click)="search()">Try again</button>
              }
            </li>
          } @else {
            <li class="py-6 text-center text-xs text-muted-foreground">
              {{ query.value || filterCount() > 0 ? 'No studies match' + (query.value ? ' "' + query.value + '"' : '') + (filterCount() > 0 ? ' with these filters' : '') + '. Try fewer words or clear the filters.' : 'No studies found.' }}
            </li>
          }
        }
      </ul>

      <div class="mt-2 flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>{{ rangeLabel() }}</span>
        <div class="flex items-center gap-1">
          <select class="wt-select h-7 w-auto text-xs" aria-label="Studies per page" (change)="changePageSize($event)">
            @for (size of pageSizeOptions; track size) {
              <option [value]="size" [selected]="size === pageSize()">{{ size }}</option>
            }
          </select>
          <button hlmBtn variant="ghost" size="icon-sm" type="button" aria-label="Previous page"
            [disabled]="pageIndex() === 0" (click)="goToPage(pageIndex() - 1)"><ng-icon name="lucideChevronLeft" /></button>
          <button hlmBtn variant="ghost" size="icon-sm" type="button" aria-label="Next page"
            [disabled]="(pageIndex() + 1) * pageSize() >= totalCount()" (click)="goToPage(pageIndex() + 1)"><ng-icon name="lucideChevronRight" /></button>
        </div>
      </div>
    } @else {
      <div class="grid place-items-center py-10"><hlm-spinner class="size-5" /></div>
    }
  `,
})
export class StudySearchComponent {
  private readonly studyService = inject(StudyService);
  private readonly mapState = inject(MapStateService);
  private readonly layout = inject(LayoutStateService);
  private readonly destroyRef = inject(DestroyRef);

  readonly pageSizeOptions = PAGE_SIZE_OPTIONS;
  readonly query = new FormControl('', { nonNullable: true });
  readonly focused = signal(false);
  readonly expandedId = signal<bigint | null>(null);
  readonly currentStudyId = computed(() => this.mapState.currentStudy()?.id);

  /** The current page of studies; undefined until the first response arrives. */
  readonly studies = signal<StudyDTO[] | undefined>(undefined);
  readonly totalCount = signal(0);
  /** The last request for studies failed, so an empty list means "unknown", not "none". */
  readonly loadFailed = signal(false);
  /** Why the list could not be loaded. */
  readonly failure = signal<LoadFailure | null>(null);
  readonly pageIndex = signal(0);
  private readonly stored = readStored<Stored>(STORAGE_KEY);
  readonly pageSize = signal(PAGE_SIZE_OPTIONS.find(size => size === this.stored.pageSize) ?? PAGE_SIZE_OPTIONS[0]);
  /** When the list on screen was saved, if the server could not be reached and a saved page stands in; null for a fresh list. */
  readonly savedAt = signal<number | null>(null);
  protected ago(at: number): string { return savedAgo(at); }
  readonly filtersOpen = signal(false);
  readonly taxon = signal('');
  readonly sensor = signal('');
  readonly filterCount = computed(() => (this.taxon() ? 1 : 0) + (this.sensor() ? 1 : 0));
  /** The species and sensors that studies have. Asked once, when the filters are first looked at (or one is already set). */
  readonly facets = toSignal(
    toObservable(computed(() => this.filtersOpen() || this.filterCount() > 0 || this.typedText().trim().length >= MIN_QUERY_LENGTH)).pipe(
      first(wanted => wanted),
      switchMap(() => this.studyService.getStudyFacets().pipe(catchError(() => of(null as StudyFacets | null)))),
    ),
    { initialValue: null as StudyFacets | null },
  );
  readonly sortOrder = signal<SortOrder>(this.stored.sortOrder === 'desc' ? 'desc' : 'asc');

  readonly rangeLabel = computed(() => {
    const total = this.totalCount();
    if (total === 0) return '0 studies';
    const first = this.pageIndex() * this.pageSize() + 1;
    return `${first}–${Math.min(total, first + this.pageSize() - 1)} of ${total}`;
  });

  private readonly typedText = toSignal(this.query.valueChanges.pipe(debounceTime(100)), { initialValue: '' });

  /**
   * Every study name the map knows, so a suggestion can come from any page of the list. If the map's markers could not be loaded,
   * the names on the current page stand in. Built once per catalog, not per keystroke.
   */
  private readonly nameIndex = computed(() => {
    const catalog = this.mapState.catalog();
    const names = catalog.size > 0 ? [...catalog.values()].map(study => study.name) : (this.studies() ?? []).map(study => study.name);
    return buildSuggestionIndex(names);
  });

  /** Names that contain what has been typed, the closest matches first (see study-suggestions.ts). */
  readonly suggestions = computed<Suggestion[]>(() => suggest(this.nameIndex(), this.typedText(), MAX_SUGGESTIONS));
  private readonly taxaIndex = computed(() => buildSuggestionIndex((this.facets()?.taxa ?? []).map(item => item.name)));
  /** Study names first, then up to three species that contain the text: choosing one filters the list by it. */
  readonly entries = computed<Entry[]>(() => [
    ...this.suggestions().map(item => ({ ...item, kind: 'study' as const })),
    ...suggest(this.taxaIndex(), this.typedText(), MAX_SPECIES_SUGGESTIONS).map(item => ({ ...item, kind: 'species' as const })),
  ]);
  /** The suggestion the arrow keys are on, or -1. */
  readonly active = signal(-1);
  readonly open = computed(() => this.focused() && this.entries().length > 0);

  private readonly pageRequests = new Subject<{ pageIndex: number; pageSize: number }>();

  /** A study picked on the map, to be opened in the list once the page that shows it has arrived. */
  private pendingReveal: StudyDTO | null = null;

  constructor() {
    // A new list of suggestions starts with none chosen.
    effect(() => {
      this.entries();
      untracked(() => this.active.set(-1));
    });

    effect(() => {
      const value: Stored = { pageSize: this.pageSize(), sortOrder: this.sortOrder() };
      untracked(() => writeStored(STORAGE_KEY, value));
    });

    // Clicking a study on the map shows that study here: the list is narrowed to its name and the study opens.
    effect(() => {
      if (!this.mapState.revealedStudy()) return;
      untracked(() => {
        const study = this.mapState.consumeReveal();
        if (!study) return;
        this.pendingReveal = study;
        this.query.setValue(study.name);
        this.search();
      });
    });

    this.pageRequests
      .pipe(
        // A newer request replaces an older one still in flight, so a slow response can't overwrite a fast one.
        switchMap(({ pageIndex, pageSize }) => {
          const key = pageKey({ pageIndex, pageSize, sortOrder: this.sortOrder(), query: this.query.value, taxon: this.taxon(), sensor: this.sensor() });
          return this.studyService.getStudies(pageIndex, pageSize, 'name', this.sortOrder(), 'name', this.query.value, { taxon: this.taxon(), sensor: this.sensor() }).pipe(
            tap(result => cachePage(key, { data: result.data, totalCount: result.totalCount, pageIndex: result.pageIndex, pageSize: result.pageSize })),
            catchError(error => {
              // The last list received for this very question stands in, marked as old, so a browse is not lost to a bad moment.
              const saved = readPage(key);
              if (saved !== null && !(error instanceof HttpErrorResponse && error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 429)) {
                this.loadFailed.set(false);
                this.savedAt.set(saved.savedAt);
                this.studies.set(saved.data as StudyDTO[]);
                this.totalCount.set(saved.totalCount);
                this.pageIndex.set(saved.pageIndex);
                this.mapState.setStudies(new Map((saved.data as StudyDTO[]).map(study => [study.id, study])));
                return EMPTY;
              }
              const failure = describeLoadError(error, 'The studies');
              this.failure.set(failure);
              // A list that is already on screen stays, so the reason comes as a message; an empty one says it in place.
              if ((this.studies() ?? []).length > 0) toast.error(failure.message);
              this.loadFailed.set(true);
              this.studies.update(current => current ?? []);
              return EMPTY;
            }),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(result => {
        this.loadFailed.set(false);
        this.savedAt.set(null);
        this.studies.set(result.data);
        this.totalCount.set(result.totalCount);
        this.pageIndex.set(result.pageIndex);
        this.pageSize.set(result.pageSize);
        this.mapState.setStudies(new Map(result.data.map(study => [study.id, study])));

        const wanted = this.pendingReveal;
        if (wanted) {
          this.pendingReveal = null;
          // Ids from the map may be numbers where the list has bigints, so compare them as text.
          const shown = result.data.find(study => String(study.id) === String(wanted.id));
          this.expandedId.set(shown?.id ?? null);
        }
      });

    this.search();
  }

  /** Runs the search from the first page. */
  search(): void {
    this.focused.set(false);
    this.pageRequests.next({ pageIndex: 0, pageSize: this.pageSize() });
  }

  toggleSortOrder(): void {
    this.sortOrder.update(order => (order === 'asc' ? 'desc' : 'asc'));
    this.search();
  }

  goToPage(pageIndex: number): void {
    this.pageRequests.next({ pageIndex, pageSize: this.pageSize() });
  }

  changePageSize(event: Event): void {
    this.pageRequests.next({ pageIndex: 0, pageSize: Number((event.target as HTMLSelectElement).value) });
  }

  clear(): void {
    this.query.setValue('');
    this.search();
  }

  selectEntry(entry: Entry): void {
    if (entry.kind === 'species') {
      this.taxon.set(entry.name);
      this.query.setValue('');
    } else {
      this.query.setValue(entry.name);
    }
    this.search();
  }

  setTaxon(value: string): void {
    if (value.trim() === this.taxon()) return;
    this.taxon.set(value.trim());
    this.search();
  }

  setSensor(value: string): void {
    this.sensor.set(value);
    this.search();
  }

  clearFilters(): void {
    this.taxon.set('');
    this.sensor.set('');
    this.search();
  }

  onKey(event: KeyboardEvent): void {
    const count = this.entries().length;
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp':
        if (!this.open()) return;
        event.preventDefault();
        this.active.update(at => (event.key === 'ArrowDown' ? (at + 1) % count : (at <= 0 ? count : at) - 1));
        break;
      case 'Enter':
        // With a suggestion chosen, Enter takes it; otherwise it submits the typed text as before.
        if (this.open() && this.active() >= 0) {
          event.preventDefault();
          this.selectEntry(this.entries()[this.active()]);
        }
        break;
      case 'Escape':
        if (this.open()) {
          event.preventDefault();
          this.focused.set(false);
        }
        break;
    }
  }

  closeSuggestions(): void {
    this.focused.set(false);
  }

  toggleExpanded(study: StudyDTO): void {
    this.expandedId.update(id => (id === study.id ? null : study.id));
  }

  /** Makes this the study whose animals are listed, and brings the map to it. */
  selectStudy(study: StudyDTO): void {
    this.mapState.setCurrentStudy(study);
    this.mapState.setFocusedStudy(study.id);
    this.layout.open('animals');
    // The Animals panel now carries the study's name, so fold the details away and give it the room.
    this.expandedId.set(null);
  }

  /** Moves the map to a study. On a phone the sheet closes so the map shows. */
  panToStudy(studyId: bigint): void {
    this.mapState.setFocusedStudy(studyId);
    if (this.layout.isMobile()) this.layout.close('studies');
  }
}
