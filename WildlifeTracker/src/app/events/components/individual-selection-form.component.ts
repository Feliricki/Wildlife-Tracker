import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, output, signal } from '@angular/core';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmCheckbox } from '@spartan-ng/helm/checkbox';
import { HlmSpinner } from '@spartan-ng/helm/spinner';
import { LoadState } from '../../shared/load-state';
import { Animal } from '../../studies/animal';
import { EventProfiles } from '../../studies/track-options';
import { EVENT_PROFILE_OPTIONS } from '../event-profile-options';

/** What the user asked for: these animals, seen through this sensor and thinned out by this profile. */
export interface TrackSelection {
  profile: EventProfiles;
  sensor: string;
  identifiers: string[];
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
          <label class="wt-field-label" for="profile">Reduction profile</label>
          <select id="profile" class="wt-select" [disabled]="loadState() === 'idle'" (change)="selectProfile($event)"
            title="Limit the number of events to improve performance and reduce clutter.">
            @for (option of profileOptions; track option.value) {
              <option [value]="option.value" [selected]="option.value === profile()">{{ option.name }}</option>
            }
          </select>
        </div>
        <div>
          <label class="wt-field-label" for="sensor">Sensor</label>
          <select id="sensor" class="wt-select" [disabled]="loadState() === 'idle' || sensors().length === 0"
            (change)="sensor.set($any($event.target).value)">
            @for (option of sensors(); track option) {
              <option [value]="option" [selected]="option === sensor()">{{ option }}</option>
            } @empty {
              <option value="">None</option>
            }
          </select>
        </div>
      </div>
      @if (loadState() === 'loaded' && sensors().length === 0) {
        <p class="-mt-1 text-xs text-muted-foreground">This study has no location sensor.</p>
      }

      <div>
        <div class="mb-1 flex items-center justify-between">
          <span class="text-xs text-muted-foreground">
            Animals @if (animals().length > 0) { <span>({{ selected().size }} of {{ animals().length }})</span> }
          </span>
          <button type="button" class="text-xs text-highlight hover:underline disabled:opacity-50 disabled:no-underline"
            [disabled]="loadState() !== 'loaded' || animals().length === 0" (click)="toggleAll()">
            {{ allSelected() ? 'Clear all' : 'Select all' }}
          </button>
        </div>

        <div class="max-h-56 overflow-y-auto rounded-lg border" role="group" aria-label="Animals">
          @if (loadState() === 'loading') {
            <div class="flex items-center gap-2 p-3 text-xs text-muted-foreground"><hlm-spinner class="size-4" /> Loading animals</div>
          } @else if (loadState() === 'error') {
            <p class="p-3 text-xs text-destructive">The animals of this study could not be loaded.</p>
          } @else if (animals().length === 0) {
            <p class="p-3 text-xs text-muted-foreground">No animals to show.</p>
          } @else {
            @for (animal of animals(); track animal.localIdentifier; let i = $index) {
              <label class="flex cursor-pointer items-center gap-2 px-2.5 py-1.5 hover:bg-accent/60" [for]="'animal-' + i">
                <hlm-checkbox [inputId]="'animal-' + i" [checked]="isSelected(animal)" (checkedChange)="toggle(animal)" />
                <span class="min-w-0 flex-1 truncate">{{ animal.localIdentifier }}</span>
              </label>
            }
          }
        </div>
      </div>

      <button hlmBtn type="submit" class="h-8 w-full" [disabled]="!canSubmit()">Show on map</button>
    </form>
  `,
})
export class IndividualSelectionFormComponent {
  readonly animals = input.required<readonly Animal[]>();
  readonly loadState = input.required<LoadState>();
  /** The location sensors of the study. The first one is chosen whenever this changes. */
  readonly sensors = input.required<readonly string[]>();

  readonly submitted = output<TrackSelection>();

  protected readonly profileOptions = EVENT_PROFILE_OPTIONS;
  protected readonly profile = signal<EventProfiles>(EVENT_PROFILE_OPTIONS[0].value);

  // A linkedSignal follows its source: a new study brings a new list of sensors and animals, and these start over.
  protected readonly sensor = linkedSignal<readonly string[], string | null>({
    source: this.sensors,
    computation: sensors => sensors.at(0) ?? null,
  });
  protected readonly selected = linkedSignal<readonly Animal[], ReadonlySet<string>>({
    source: this.animals,
    computation: () => new Set(),
  });

  protected readonly allSelected = computed(
    () => this.animals().length > 0 && this.selected().size === this.animals().length);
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

    this.submitted.emit({ profile: this.profile(), sensor, identifiers: [...this.selected()] });
  }
}
