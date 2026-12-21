import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import type { Color } from '@deck.gl/core';
import { ControlValue } from '../../deck-gl/layer-control-change';
import { LAYER_DEFAULTS } from '../../deck-gl/layer-defaults';
import { LAYER_INFO, LAYER_TYPES, LayerType, layerCategory } from '../../deck-gl/layer-type';
import { MapStateService } from '../../services/map-state.service';
import { OverlayStateService } from '../../services/overlay-state.service';
import { CONTROLS, Control, UNIFORM_COLOR } from '../visualization-controls.config';
import { ControlFieldComponent } from './control-field.component';

/** Tunes how the events are drawn. What is offered depends on the selected layer; see the config. */
@Component({
  selector: 'app-visualization-controls',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ControlFieldComponent],
  template: `
    <div class="flex flex-col gap-4 pt-1">
      <div>
        <label class="wt-field-label" for="layer-type">Layer</label>
        <select id="layer-type" class="wt-select" (change)="selectLayer($event)">
          @for (option of layerOptions; track option.type) {
            <option [value]="option.type" [selected]="option.type === layer()">{{ option.label }}</option>
          }
        </select>
      </div>

      @if (!enabled()) {
        <p class="rounded-lg border border-dashed p-3 text-xs text-muted-foreground">
          Choose a study and animals, then show them on the map. These controls change how the events are drawn.
        </p>
      }

      <div class="flex flex-col gap-4">
        @for (control of visible(); track control.field) {
          <app-control-field [control]="control" [value]="valueOf(control)" [disabled]="!enabled()"
            (changed)="change(control, $event)" />
        }
      </div>
    </div>
  `,
})
export class VisualizationControlsComponent {
  private readonly overlay = inject(OverlayStateService);
  private readonly mapState = inject(MapStateService);

  protected readonly layer = this.overlay.currentLayer;
  protected readonly layerOptions = LAYER_TYPES.map(type => ({ type, label: LAYER_INFO[type].label }));
  private readonly category = computed(() => layerCategory(this.layer()));

  /** The controls only do something once there are events on the map. */
  protected readonly enabled = computed(() => this.mapState.eventSummary() !== null);

  protected readonly visible = computed(() =>
    CONTROLS[this.category()]
      .filter(control => !control.layers || control.layers.includes(this.layer()))
      .map(control => (control.kind === 'select'
        ? { ...control, options: control.options.filter(option => !option.layers || option.layers.includes(this.layer())) }
        : control)));

  /** What the user set, or else what the layer is drawn with by default. */
  protected valueOf(control: Control): ControlValue | undefined {
    if (control.field === UNIFORM_COLOR) return this.overlay.uniformColor();
    const fallback = control.kind === 'switch' ? (control.defaultValue ?? false) : LAYER_DEFAULTS[this.layer()][control.field];
    return this.overlay.controlValues()[this.category()][control.field] ?? fallback;
  }

  protected selectLayer(event: Event): void {
    this.overlay.setCurrentLayer((event.target as HTMLSelectElement).value as LayerType);
  }

  protected change(control: Control, value: ControlValue): void {
    if (control.field === UNIFORM_COLOR) {
      this.overlay.setUniformColor(value as Color);
      return;
    }
    this.overlay.applyControlChange({ category: this.category(), field: control.field, value });
  }
}
