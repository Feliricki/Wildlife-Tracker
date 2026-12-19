import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { HlmInput } from '@spartan-ng/helm/input';
import { HlmSwitch } from '@spartan-ng/helm/switch';
import { ControlValue } from '../../deck-gl/layer-control-change';
import { hexToRgba, rgbaToHex } from '../color-utils';
import { Control } from '../visualization-controls.config';

/**
 * One control of the display panel. Which widget it shows follows the control's kind, so a new kind of
 * control is a new case here and a new entry in the config, and nothing else.
 */
@Component({
  selector: 'app-control-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HlmInput, HlmSwitch],
  template: `
    @let c = control();
    @switch (c.kind) {
      @case ('slider') {
        <div>
          <div class="mb-1.5 flex items-baseline justify-between">
            <label class="text-xs text-muted-foreground" [for]="id()">{{ c.label }}</label>
            <span class="font-mono text-xs">{{ shown() }}</span>
          </div>
          <input class="wt-range" type="range" [id]="id()" [min]="c.min" [max]="c.max" [step]="c.step ?? 1"
            [value]="numeric()" [disabled]="disabled()" [style.--pct.%]="percentOfRange()"
            (input)="changed.emit(asNumber($event))" />
        </div>
      }
      @case ('select') {
        <div>
          <label class="wt-field-label" [for]="id()">{{ c.label }}</label>
          <select class="wt-select" [id]="id()" [disabled]="disabled()" (change)="pickOption($event)">
            @for (option of options(); track option.label; let i = $index) {
              <option [value]="i" [selected]="i === selectedIndex()">{{ option.label }}</option>
            }
          </select>
        </div>
      }
      @case ('color') {
        <div>
          <label class="wt-field-label" [for]="id()">{{ c.label }}</label>
          <div class="flex items-center gap-2">
            <input type="color" class="size-8 shrink-0 cursor-pointer rounded-md border bg-transparent p-0.5 disabled:opacity-50"
              [id]="id()" [value]="hex()" [disabled]="disabled()" (input)="changed.emit(asColor($event))" />
            <input hlmInput class="h-8 font-mono text-xs" [value]="hex()" [disabled]="disabled()"
              [attr.aria-label]="c.label + ' as hex'" maxlength="7" (change)="typeColor($event)" />
          </div>
        </div>
      }
      @case ('switch') {
        <div class="flex items-center justify-between">
          <label class="text-xs text-muted-foreground" [for]="id()">{{ c.label }}</label>
          <hlm-switch [inputId]="id()" [checked]="value() === true" [disabled]="disabled()" (checkedChange)="changed.emit($event)" />
        </div>
      }
      @case ('text') {
        <div>
          <label class="wt-field-label" [for]="id()">{{ c.label }}</label>
          <input hlmInput class="h-8 text-[13px]" [id]="id()" [value]="value() ?? ''" [disabled]="disabled()"
            [attr.placeholder]="c.placeholder ?? null" (change)="changed.emit(asText($event))" />
        </div>
      }
      @case ('number') {
        <div>
          <label class="wt-field-label" [for]="id()">{{ c.label }}{{ c.unit ? ' (' + c.unit + ')' : '' }}</label>
          <input hlmInput type="number" class="h-8 text-[13px]" [id]="id()" [value]="numeric()" [disabled]="disabled()"
            [attr.min]="c.min ?? null" [attr.max]="c.max ?? null" [attr.step]="c.step ?? null" (change)="commitNumber($event)" />
        </div>
      }
    }
  `,
})
export class ControlFieldComponent {
  readonly control = input.required<Control>();
  readonly value = input<ControlValue | undefined>(undefined);
  readonly disabled = input(false);
  readonly changed = output<ControlValue>();

  protected readonly id = computed(() => `control-${this.control().field}`);
  protected readonly numeric = computed(() => Number(this.value() ?? 0));

  protected readonly options = computed(() => {
    const c = this.control();
    return c.kind === 'select' ? c.options : [];
  });

  protected readonly selectedIndex = computed(() => {
    const current = JSON.stringify(this.value());
    return this.options().findIndex(option => JSON.stringify(option.value) === current);
  });

  protected readonly hex = computed(() => rgbaToHex(this.value()));

  protected readonly percentOfRange = computed(() => {
    const c = this.control();
    if (c.kind !== 'slider') return 0;
    return ((this.numeric() - c.min) / (c.max - c.min)) * 100;
  });

  protected readonly shown = computed(() => {
    const c = this.control();
    if (c.kind !== 'slider') return '';
    return c.percent ? `${Math.round(this.numeric() * 100)}%` : `${this.numeric()}${c.unit ?? ''}`;
  });

  protected asNumber(event: Event): number {
    return (event.target as HTMLInputElement).valueAsNumber;
  }

  protected asText(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected asColor(event: Event) {
    return hexToRgba((event.target as HTMLInputElement).value);
  }

  protected typeColor(event: Event): void {
    const box = event.target as HTMLInputElement;
    const text = box.value.trim();
    if (/^#[0-9a-fA-F]{6}$/.test(text)) this.changed.emit(hexToRgba(text));
    else box.value = this.hex();
  }

  protected pickOption(event: Event): void {
    const option = this.options()[Number((event.target as HTMLSelectElement).value)];
    if (option) this.changed.emit(option.value);
  }

  // An empty or out-of-range entry snaps back to the nearest value that is allowed.
  protected commitNumber(event: Event): void {
    const c = this.control();
    if (c.kind !== 'number') return;
    const box = event.target as HTMLInputElement;
    const typed = box.valueAsNumber;
    const clamped = Number.isFinite(typed)
      ? Math.min(c.max ?? Infinity, Math.max(c.min ?? -Infinity, typed))
      : this.numeric();
    box.value = String(clamped);
    this.changed.emit(clamped);
  }
}
