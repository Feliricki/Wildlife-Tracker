import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSliderModule } from '@angular/material/slider';

/** A label, a slider and a number box that all edit the same value. */
@Component({
  selector: 'app-slider-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatSliderModule, MatFormFieldModule, MatInputModule],
  template: `
    <div class="slider-field">
      <span>{{ label() }}: {{ shown() }}</span>
      <div class="slider-field__row">
        <mat-slider class="slider-field__slider" [min]="min()" [max]="max()" [step]="step()" [disabled]="disabled()">
          <input matSliderThumb [value]="value()" (valueChange)="value.set($event)">
        </mat-slider>
        <mat-form-field class="slider-field__number dense-5">
          <input matInput type="number" [min]="min()" [max]="max()" [step]="step()" [value]="value()"
            [disabled]="disabled()" (input)="typed($event)" (change)="committed($event)">
        </mat-form-field>
      </div>
    </div>
  `,
  styles: [`
    .slider-field {
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
    }
    .slider-field__row {
      display: flex;
      align-items: center;
      gap: 1rem;
    }
    .slider-field__slider {
      flex: 1;
    }
    .slider-field__number {
      width: 80px;
    }
  `],
})
export class SliderFieldComponent {
  readonly label = input.required<string>();
  readonly min = input.required<number>();
  readonly max = input.required<number>();
  readonly step = input(1);
  readonly unit = input('');
  /** For values between 0 and 1: shown as a percentage. */
  readonly percent = input(false);
  readonly disabled = input(false);

  /** Two-way: `[(value)]`, or `[value]` with `(valueChange)`. */
  readonly value = model.required<number>();

  protected readonly shown = computed(() =>
    this.percent() ? `${Math.round(this.value() * 100)}%` : `${this.value()}${this.unit()}`);

  // While typing, only values within range are applied, so "6" on the way to "60" doesn't get pushed up to the minimum.
  protected typed(event: Event): void {
    const typed = (event.target as HTMLInputElement).valueAsNumber;
    if (Number.isFinite(typed) && typed >= this.min() && typed <= this.max()) this.value.set(typed);
  }

  // When the box is left, an out-of-range or empty entry snaps to the nearest valid value.
  protected committed(event: Event): void {
    const box = event.target as HTMLInputElement;
    const typed = box.valueAsNumber;
    const valid = Number.isFinite(typed) ? Math.min(this.max(), Math.max(this.min(), typed)) : this.value();
    this.value.set(valid);
    box.value = String(valid);
  }
}
