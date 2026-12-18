import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MtxColorpickerModule } from '@ng-matero/extensions/colorpicker';
import { ControlValue } from '../../deck-gl/layer-control-change';
import { LAYER_DEFAULTS } from '../../deck-gl/layer-defaults';
import { layerCategory } from '../../deck-gl/layer-type';
import { MapStateService } from '../../services/map-state.service';
import { OverlayStateService } from '../../services/overlay-state.service';
import { hexToRgba } from '../color-utils';
import {
  CONTROLS, ColorControl, Control, SelectControl, SliderControl, isColor, isSelect, isSlider,
} from '../visualization-controls.config';
import { SliderFieldComponent } from './slider-field.component';

/** Tunes how the events are drawn. What is offered depends on the selected layer; see the config. */
@Component({
  selector: 'app-visualization-controls',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatFormFieldModule, MatInputModule, MatSelectModule, MtxColorpickerModule, SliderFieldComponent],
  template: `
    <div class="control-panel">
      <div class="control-panel__row">
        @for (control of selects(); track control.field) {
          <mat-form-field appearance="outline" class="control-panel__item dense-5">
            <mat-label>{{ control.label }}</mat-label>
            <mat-select [value]="valueOf(control)" [disabled]="!enabled()"
              (selectionChange)="change(control, $event.value)">
              @for (option of optionsFor(control); track option.label) {
                <mat-option [value]="option.value">{{ option.label }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
        }
        @for (control of colors(); track control.field) {
          <mat-form-field appearance="outline" class="control-panel__item dense-5">
            <mat-label>{{ control.label }}</mat-label>
            <input matInput [mtxColorpicker]="picker" [disabled]="!enabled()"
              (colorChange)="pickColor(control, $event.value)">
            <mtx-colorpicker-toggle matSuffix [for]="picker"></mtx-colorpicker-toggle>
            <mtx-colorpicker #picker></mtx-colorpicker>
          </mat-form-field>
        }
      </div>

      @for (control of sliders(); track control.field) {
        <app-slider-field [label]="control.label" [min]="control.min" [max]="control.max" [step]="control.step ?? 1"
          [unit]="control.unit ?? ''" [percent]="control.percent ?? false" [disabled]="!enabled()"
          [value]="numberOf(control)" (valueChange)="change(control, $event)" />
      }
    </div>
  `,
  styles: [`
    .control-panel {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }
    .control-panel__row {
      display: flex;
      flex-wrap: wrap;
      gap: 1rem;
    }
    .control-panel__item {
      flex: 1;
      min-width: 8rem;
    }
  `],
})
export class VisualizationControlsComponent {
  private readonly overlay = inject(OverlayStateService);
  private readonly mapState = inject(MapStateService);

  private readonly layer = this.overlay.currentLayer;
  private readonly category = computed(() => layerCategory(this.layer()));

  /** The controls only do something once there are events on the map. */
  protected readonly enabled = computed(() => this.mapState.eventSummary() !== null);

  private readonly visible = computed(() =>
    CONTROLS[this.category()].filter(control => !control.layers || control.layers.includes(this.layer())));
  protected readonly selects = computed(() => this.visible().filter(isSelect));
  protected readonly colors = computed(() => this.visible().filter(isColor));
  protected readonly sliders = computed(() => this.visible().filter(isSlider));

  /** What the user set, or else what the layer is drawn with by default. */
  protected valueOf(control: Control): ControlValue | undefined {
    return this.overlay.controlValues()[this.category()][control.field] ?? LAYER_DEFAULTS[this.layer()][control.field];
  }

  protected numberOf(control: SliderControl): number {
    return this.valueOf(control) as number;
  }

  protected optionsFor(control: SelectControl) {
    return control.options.filter(option => !option.layers || option.layers.includes(this.layer()));
  }

  protected pickColor(control: ColorControl, hex: string | null): void {
    if (hex !== null) this.change(control, hexToRgba(hex));
  }

  protected change(control: Control, value: ControlValue): void {
    this.overlay.applyControlChange({ category: this.category(), field: control.field, value });
  }
}
