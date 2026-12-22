import { ChangeDetectionStrategy, Component, computed, effect, input, linkedSignal, output, signal, untracked } from '@angular/core';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmCheckbox } from '@spartan-ng/helm/checkbox';
import { HlmSpinner } from '@spartan-ng/helm/spinner';
import { readStored, writeStored } from '../../services/persistence';
import { readSelection, stillThere, writeSelection } from '../../studies/study-cache';
import { selectionKey } from '../../studies/track-request';
import { LoadState } from '../../shared/load-state';
import { Animal } from '../../studies/animal';
import { EventProfiles } from '../../studies/track-options';
import { EVENT_PROFILE_OPTIONS } from '../event-profile-options';

/** What the user asked for: these animals, seen through this sensor and thinned out by this profile. */
export interface TrackSelection {
  profile: EventProfiles;
  sensor: string;
  identifiers: string[];
  /** Unix time in milliseconds; either end may be open. */
  start?: number;
  end?: number;
}

/**
 * Pick the animals of a study to show on the map, together with the sensor and the event reduction profile.
 *
 * All the state is signals. The selection is a set of identifiers, so ticking a box or selecting every animal
 * costs one copy of that set, no matter how many animals there are.
 */
@Component({
  selector: 'app-individual-selection-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HlmButton, HlmCheckbox, HlmSpinner],
  template: `
    <form class="flex flex-col gap-3" (submit)="submit($event)">
      <div class="grid grid-cols-2 gap-2">
        <div>
          <label class="wt-field-label" for="profile">Thin out events</label>
          <select id="profile" class="wt-select" [disabled]="loadState() === 'idle'" (change)="selectProfile($event)"
            title="Keep fewer events per animal to load faster and reduce clutter.">
            @for (option of profileOptions; track option.value) {
              <option [value]="option.value" [selected]="option.value === profile()">{{ option.name }}</option>
            }
          </select>
        </div>
        <div>
          @if (sensors().length === 1) {
            <!-- Almost every study has one location sensor, so there is nothing to choose: just say which it is. -->
            <span class="wt-field-label">Sensor</span>
            <p class="flex h-8 items-center rounded-lg border border-dashed px-2.5 text-[13px]">{{ sensors()[0] }}</p>
          } @else {
            <label class="wt-field-label" for="sensor">Sensor</label>
            <select id="sensor" class="wt-select" [disabled]="loadState() === 'idle' || sensors().length === 0"
              (change)="sensor.set($any($event.target).value)">
              @for (option of sensors(); track option) {
                <option [value]="option" [selected]="option === sensor()">{{ option }}</option>
              } @empty {
                <option value="">None</option>
              }
            </select>
          }
        </div>
      </div>
      @if (loadState() === 'loaded' && sensors().length === 0) {
        <p class="-mt-1 text-xs text-muted-foreground">This study has no location sensor.</p>
      }

      <div class="grid grid-cols-2 gap-2">
        <div>
          <label class="wt-field-label" for="range-from">From</label>
          <input id="range-from" type="date" class="wt-select" [min]="minDate()" [max]="to() || maxDate()" [value]="from()"
            [disabled]="loadState() === 'idle'" (change)="from.set($any($event.target).value)" />
        </div>
        <div>
          <label class="wt-field-label" for="range-to">To</label>
          <input id="range-to" type="date" class="wt-select" [min]="from() || minDate()" [max]="maxDate()" [value]="to()"
            [disabled]="loadState() === 'idle'" (change)="to.set($any($event.target).value)" />
        </div>
      </div>

      <div>
        <div class="mb-1 flex items-center justify-between">
          <span class="text-xs text-muted-foreground">
            Animals @if (animals().length > 0) { <span>({{ selected().size }} of {{ animals().length }})</span> }
          </span>
          <button type="button" class="text-xs text-highlight hover:underline disabled:opacity-50 disabled:no-underline"
            [disabled]="loadState() !== 'loaded' || animals().length === 0" (click)="toggleAll()">
            {{ allSelected() ? 'Clear all' : 'Select all' }}
          </button>
          <button type="button" class="text-xs text-muted-foreground hover:underline disabled:opacity-50 disabled:no-underline"
            title="Ask the server for this study's animals again." [disabled]="loadState() === 'loading' || studyId() === undefined"
            (click)="refresh.emit()">Refresh</button>
        </div>

        <div class="max-h-56 overflow-y-auto rounded-lg border" role="group" aria-label="Animals">
          @if (loadState() === 'loading') {
            <div class="flex items-center gap-2 p-3 text-xs text-muted-foreground"><hlm-spinner class="size-4" /> Loading animals</div>
          } @else if (loadState() === 'error') {
            <div class="flex flex-col items-start gap-2 p-3 text-xs text-destructive" role="alert">
              <p>{{ errorMessage() ?? 'The animals of this study could not be loaded. Try again.' }}</p>
              @if (canRetry()) {
                <button hlmBtn type="button" variant="outline" size="sm" class="h-7" (click)="retry.emit()">Try again</button>
              }
            </div>
          } @else if (animals().length === 0) {
            <p class="p-3 text-xs text-muted-foreground">No animals to show.</p>
          } @else {
            @for (animal of animals(); track animal.localIdentifier; let i = $index) {
              <label class="flex cursor-pointer items-center gap-2 px-2.5 py-1.5 hover:bg-accent/60" [for]="'animal-' + i">
                <hlm-checkbox [inputId]="'animal-' + i" [checked]="isSelected(animal)" (checkedChange)="toggle(animal)" />
                <span class="min-w-0 flex-1 truncate">{{ animal.localIdentifier }}</span>
                @if (onMap().has(animal.localIdentifier)) {
                  <span class="shrink-0 rounded-full bg-highlight/15 px-1.5 py-px text-[10px] text-highlight">on map</span>
                }
              </label>
            }
          }
        </div>
      </div>

      <!-- Pinned to the bottom of the panel's scroll area so the button is in view however long the list of animals is. -->
      <div class="sticky -bottom-3 z-10 -mx-3 -mb-3 flex flex-col gap-1.5 border-t bg-card px-3 pt-2 pb-3">
        @if (shownHere()) {
          <!-- The line is always there (just invisible) so ticking a box doesn't make the panel jump. -->
          <p class="text-xs text-muted-foreground" [class.invisible]="!dirty()" [attr.role]="dirty() ? 'status' : null">The map still shows the earlier selection.</p>
        }
        <button hlmBtn type="submit" class="h-8 w-full" [disabled]="!canSubmit() || unchanged()">{{ unchanged() ? 'Up to date' : shownHere() ? 'Update map' : 'Show on map' }}</button>
      </div>
    </form>
  `,
})
export class IndividualSelectionFormComponent {
  readonly animals = input.required<readonly Animal[]>();
  readonly loadState = input.required<LoadState>();
  /** Why the animals could not be loaded, when they could not. */
  readonly errorMessage = input<string | null>(null);
  /** False when trying again is pointless (no access). */
  readonly canRetry = input(true);
  /** The location sensors of the study. The first one is chosen whenever this changes. */
  readonly sensors = input.required<readonly string[]>();
  /** The study the animals belong to. What is ticked is remembered under it. */
  readonly studyId = input<string | undefined>(undefined);
  /** Identifies the request the map shows now (see requestKey). */
  readonly shownKey = input<string | null>(null);

  /** The first and last dates with data in the study, if known. They bound the date pickers. */
  readonly firstDate = input<Date | string | null | undefined>(null);
  readonly lastDate = input<Date | string | null | undefined>(null);

  /** Identifiers of the animals that are on the map right now. */
  readonly onMap = input<ReadonlySet<string>>(new Set());

  readonly submitted = output<TrackSelection>();
  /** The user wants the animals loaded again after a failure. */
  readonly retry = output<void>();
  /** The user wants the animals of the study fetched again, ignoring what was saved. */
  readonly refresh = output<void>();

  protected readonly profileOptions = EVENT_PROFILE_OPTIONS;
  protected readonly profile = signal<EventProfiles>(storedProfile());

  constructor() {
    effect(() => {
      const profile = this.profile();
      untracked(() => writeStored(STORAGE_KEY, { profile }));
    });

    // Remember the choice per study, but only once the study's own animals are here.
    effect(() => {
      const studyId = this.studyId();
      const ready = this.loadState() === 'loaded' && this.animals().length > 0;
      const identifiers = [...this.selected()];
      const sensor = this.sensor();
      const from = this.from();
      const to = this.to();
      if (!ready || studyId === undefined) return;
      untracked(() => writeSelection(studyId, { identifiers, sensor: sensor ?? undefined, from, to }));
    });
  }

  /** What was ticked and chosen the last time this study was open, as long as it still fits. */
  private readonly remembered = computed(() => {
    const studyId = this.studyId();
    return studyId === undefined || this.loadState() !== 'loaded' ? null : readSelection(studyId);
  });

  // A linkedSignal follows its source: a new study brings a new list of sensors and animals, and these start over.
  protected readonly sensor = linkedSignal<{ sensors: readonly string[]; saved: string | undefined }, string | null>({
    source: computed(() => ({ sensors: this.sensors(), saved: this.remembered()?.sensor })),
    computation: ({ sensors, saved }) => (saved !== undefined && sensors.includes(saved) ? saved : sensors.at(0) ?? null),
  });
  protected readonly selected = linkedSignal<{ animals: readonly Animal[]; saved: readonly string[] | undefined }, ReadonlySet<string>>({
    source: computed(() => ({ animals: this.animals(), saved: this.remembered()?.identifiers })),
    computation: ({ animals, saved }) => (saved ? stillThere(saved, animals) : new Set<string>()),
  });

  // Dates as yyyy-mm-dd, which is what <input type="date"> uses. Empty means no limit.
  protected readonly from = linkedSignal<{ sensors: readonly string[]; saved: string | undefined }, string>({
    source: computed(() => ({ sensors: this.sensors(), saved: this.remembered()?.from })),
    computation: ({ saved }) => saved ?? '',
  });
  protected readonly to = linkedSignal<{ sensors: readonly string[]; saved: string | undefined }, string>({
    source: computed(() => ({ sensors: this.sensors(), saved: this.remembered()?.to })),
    computation: ({ saved }) => saved ?? '',
  });
  protected readonly minDate = computed(() => toDay(this.firstDate()));
  protected readonly maxDate = computed(() => toDay(this.lastDate()));

  protected readonly allSelected = computed(
    () => this.animals().length > 0 && this.selected().size === this.animals().length);
  /** Some of this study's animals are on the map now. */
  protected readonly shownHere = computed(() => this.animals().some(animal => this.onMap().has(animal.localIdentifier)));
  /** What is ticked is not what is drawn. */
  protected readonly dirty = computed(() => {
    if (!this.shownHere()) return false;
    const ticked = this.selected();
    const drawn = this.onMap();
    return ticked.size !== drawn.size || [...ticked].some(id => !drawn.has(id));
  });
  /** The map already shows exactly what the form would ask for. */
  protected readonly unchanged = computed(() => {
    const studyId = this.studyId();
    const shown = this.shownKey();
    if (studyId === undefined || shown === null || !this.shownHere() || !this.canSubmit()) return false;
    return shown === selectionKey(studyId, {
      identifiers: [...this.selected()], sensor: this.sensor(), profile: this.profile(),
      start: this.startTime(), end: this.endTime(),
    });
  });
  protected readonly canSubmit = computed(
    () => this.loadState() === 'loaded' && this.selected().size > 0 && this.sensor() !== null);

  protected selectProfile(event: Event): void {
    this.profile.set((event.target as HTMLSelectElement).value as EventProfiles);
  }

  protected isSelected(animal: Animal): boolean {
    return this.selected().has(animal.localIdentifier);
  }

  protected toggle(animal: Animal): void {
    this.selected.update(current => {
      const next = new Set(current);
      if (!next.delete(animal.localIdentifier)) next.add(animal.localIdentifier);
      return next;
    });
  }

  protected toggleAll(): void {
    this.selected.set(this.allSelected() ? new Set() : new Set(this.animals().map(animal => animal.localIdentifier)));
  }

  protected submit(event: Event): void {
    event.preventDefault();
    const sensor = this.sensor();
    if (!this.canSubmit() || sensor === null) return;

    if (this.unchanged()) return;
    this.submitted.emit({
      profile: this.profile(), sensor, identifiers: [...this.selected()],
      start: this.startTime(), end: this.endTime(),
    });
  }

  private readonly startTime = computed(() => {
    const start = this.from() ? Date.parse(`${this.from()}T00:00:00Z`) : undefined;
    return Number.isNaN(start) ? undefined : start;
  });
  /** The end date is inclusive, so the range runs to the last millisecond of that day. */
  private readonly endTime = computed(() => {
    const end = this.to() ? Date.parse(`${this.to()}T23:59:59.999Z`) : undefined;
    return Number.isNaN(end) ? undefined : end;
  });
}

function toDay(value: Date | string | null | undefined): string {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
}

const STORAGE_KEY = 'wt.query';

/** The reduction profile used last time, if it is still one we offer. */
function storedProfile(): EventProfiles {
  const { profile } = readStored<{ profile: EventProfiles }>(STORAGE_KEY);
  return EVENT_PROFILE_OPTIONS.find(option => option.value === profile)?.value ?? EVENT_PROFILE_OPTIONS[0].value;
}
