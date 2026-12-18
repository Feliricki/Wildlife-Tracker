import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, output, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDividerModule } from '@angular/material/divider';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { MatTableModule } from '@angular/material/table';
import { MatTooltipModule } from '@angular/material/tooltip';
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
  imports: [
    MatButtonModule,
    MatCheckboxModule,
    MatDividerModule,
    MatFormFieldModule,
    MatIconModule,
    MatProgressBarModule,
    MatSelectModule,
    MatTableModule,
    MatTooltipModule,
  ],
  template: `
    <form class="event-form" (submit)="submit($event)">
      <div class="event-form__controls" [class.event-form__controls--mobile]="isMobile()">
        <mat-form-field class="event-form__profile-select dense-5" [appearance]="isMobile() ? 'fill' : 'outline'">
          <mat-label>Reduction Profile</mat-label>
          <mat-select [value]="profile()" (selectionChange)="profile.set($event.value)"
            [disabled]="loadState() === 'idle'"
            matTooltip="Limit the number of events to improve performance and reduce clutter.">
            @for (option of profileOptions; track option.value) {
              <mat-divider></mat-divider>
              <mat-option [value]="option.value">{{ option.name }}</mat-option>
            }
          </mat-select>
        </mat-form-field>

        <mat-form-field class="event-form__sensor-select dense-5" [appearance]="isMobile() ? 'fill' : 'outline'">
          <mat-label>Sensors</mat-label>
          <mat-select [value]="sensor()" (selectionChange)="sensor.set($event.value)"
            [disabled]="loadState() === 'idle'" matTooltip="Select a sensor type.">
            @for (option of sensors(); track option) {
              <mat-divider></mat-divider>
              <mat-option [value]="option">{{ option }}</mat-option>
            } @empty {
              <mat-option [value]="null">-</mat-option>
            }
          </mat-select>
          @if (loadState() === 'loaded' && sensors().length === 0) {
            <mat-hint>This study has no location sensor.</mat-hint>
          }
        </mat-form-field>
      </div>

      <table mat-table [dataSource]="animals()" [trackBy]="trackByIdentifier"
        class="event-form__table dense-5" [class.event-form__table--mobile]="isMobile()">

        <ng-container matColumnDef="select">
          <th mat-header-cell *matHeaderCellDef>
            <mat-checkbox [checked]="allSelected()" [indeterminate]="someSelected()"
              [disabled]="loadState() !== 'loaded'" (change)="toggleAll()"></mat-checkbox>
          </th>
          <td mat-cell *matCellDef="let animal" class="event-form__table-cell">
            <mat-checkbox [checked]="isSelected(animal)" [disabled]="loadState() !== 'loaded'"
              (click)="$event.stopPropagation()" (change)="toggle(animal)"></mat-checkbox>
          </td>
          <td mat-footer-cell *matFooterCellDef>
            <button mat-raised-button class="event-form__submit-button" color="primary" type="submit"
              [disabled]="!canSubmit()">Submit</button>
          </td>
        </ng-container>

        <ng-container matColumnDef="name">
          <th mat-header-cell class="event-form__table-header-cell" *matHeaderCellDef>
            <div class="event-form__table-header-content">
              <span>Animals</span>
              <mat-icon
                matTooltip="Each animal is assigned a unique individual identifier provided by the owner of the study."
                fontIcon="info"></mat-icon>
            </div>
          </th>
          <td mat-cell *matCellDef="let animal" class="event-form__table-cell">
            <p>{{ animal.localIdentifier }}</p>
          </td>
          <td mat-footer-cell *matFooterCellDef></td>
        </ng-container>

        <tr mat-header-row *matHeaderRowDef="displayedColumns; sticky: true"></tr>
        <tr mat-row *matRowDef="let row; columns: displayedColumns"></tr>
        @if (!isMobile()) {
          <tr mat-footer-row *matFooterRowDef="displayedColumns; sticky: true"></tr>
        }
      </table>

      @if (isMobile()) {
        <button mat-raised-button class="event-form__submit-button" color="primary" type="submit"
          [disabled]="!canSubmit()">Submit</button>
      }
    </form>

    @if (loadState() === 'loading') {
      <mat-progress-bar mode="indeterminate"></mat-progress-bar>
    }
    @if (loadState() === 'error') {
      <p class="event-form__error">The animals of this study could not be loaded.</p>
    }
  `,
  styles: [`
    .event-form {
      width: 100%;
    }

    .event-form__controls {
      display: flex;
      gap: 1rem;
      margin-bottom: 1rem;
    }

    .event-form__controls--mobile {
      flex-direction: column;
    }

    .event-form__profile-select,
    .event-form__sensor-select {
      flex: 1;
    }

    .event-form__table {
      width: 100%;
      table-layout: fixed;
    }

    .event-form__table td, .event-form__table th {
      word-wrap: break-word;
      overflow-wrap: break-word;
    }

    .event-form__table td.mat-cell, .event-form__table th.mat-header-cell {
      padding: 0 8px;
    }

    .event-form__table--mobile {
      max-height: 300px;
    }

    .event-form__submit-button {
      margin-top: 1rem;
    }

    .event-form__error {
      color: var(--mat-sys-error, #b3261e);
    }
  `],
})
export class IndividualSelectionFormComponent {
  readonly animals = input.required<readonly Animal[]>();
  readonly loadState = input.required<LoadState>();
  /** The location sensors of the study. The first one is chosen whenever this changes. */
  readonly sensors = input.required<readonly string[]>();
  readonly isMobile = input(false);

  readonly submitted = output<TrackSelection>();

  protected readonly profileOptions = EVENT_PROFILE_OPTIONS;
  protected readonly displayedColumns = ['select', 'name'];
  protected readonly profile = signal<EventProfiles>(EVENT_PROFILE_OPTIONS[0].value);

  // A linkedSignal follows its source: a new study brings a new list of sensors and animals, and these start over.
  protected readonly sensor = linkedSignal<readonly string[], string | null>({
    source: this.sensors,
    computation: sensors => sensors.at(0) ?? null,
  });
  private readonly selected = linkedSignal<readonly Animal[], ReadonlySet<string>>({
    source: this.animals,
    computation: () => new Set(),
  });

  protected readonly allSelected = computed(
    () => this.animals().length > 0 && this.selected().size === this.animals().length);
  protected readonly someSelected = computed(() => this.selected().size > 0 && !this.allSelected());
  protected readonly canSubmit = computed(
    () => this.loadState() === 'loaded' && this.selected().size > 0 && this.sensor() !== null);

  protected readonly trackByIdentifier = (_: number, animal: Animal): string => animal.localIdentifier;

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
