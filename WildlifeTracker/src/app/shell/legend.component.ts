import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideChevronDown, lucideChevronUp } from '@ng-icons/lucide';
import { colorsFor } from '../deck-gl/individual-colors';
import { LayerType } from '../deck-gl/layer-type';
import { LayoutStateService } from '../services/layout-state.service';
import { MapStateService } from '../services/map-state.service';
import { OverlayStateService } from '../services/overlay-state.service';

/**
 * Lists the animals on the map with the color of each one's track. Clicking a name switches that animal off or on,
 * which is the quickest way to see who is who in a crowd of tracks.
 */
@Component({
  selector: 'app-legend',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgIcon],
  viewProviders: [provideIcons({ lucideChevronDown, lucideChevronUp })],
  template: `
    @if (animals().length > 0) {
      <section class="w-52 rounded-xl border bg-card text-xs shadow-xl shadow-black/25" aria-label="Animals on the map">
        <header class="flex items-center gap-1 px-2.5 py-1.5">
          <button type="button" class="flex min-w-0 flex-1 items-center gap-1.5 text-left font-medium" [attr.aria-expanded]="open()"
            (click)="open.set(!open())">
            <span class="truncate">Animals on the map</span>
            <span class="text-muted-foreground">{{ visibleCount() }}/{{ animals().length }}</span>
            <ng-icon [name]="open() ? 'lucideChevronDown' : 'lucideChevronUp'" class="ml-auto shrink-0 text-muted-foreground" />
          </button>
        </header>
        @if (open()) {
          <ul class="max-h-56 overflow-y-auto border-t px-1 py-1">
            @for (animal of animals(); track animal) {
              <li class="group flex items-center gap-0.5 rounded-md hover:bg-accent">
                <button type="button" class="flex min-w-0 flex-1 items-center gap-2 rounded-md px-1.5 py-1 text-left"
                  [attr.aria-pressed]="!isHidden(animal)" (click)="state.toggleIndividual(animal)">
                  <span class="size-2.5 shrink-0 rounded-full border-2"
                    [style.borderColor]="swatch(animal)" [style.backgroundColor]="isHidden(animal) ? 'transparent' : swatch(animal)"></span>
                  <span class="truncate" [class.text-muted-foreground]="isHidden(animal)" [class.line-through]="isHidden(animal)">{{ animal }}</span>
                </button>
                <button type="button" class="shrink-0 rounded-md px-1.5 py-1 text-[10px] text-muted-foreground opacity-0 hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100"
                  [attr.aria-label]="'Show only ' + animal" (click)="state.isolateIndividual(animal)">only</button>
              </li>
            }
          </ul>
          @if (state.hiddenIndividuals().size > 0) {
            <button type="button" class="w-full border-t px-2.5 py-1.5 text-left text-highlight hover:underline" (click)="state.showAllIndividuals()">Show all</button>
          }
        }
      </section>
    }
  `,
})
export class LegendComponent {
  protected readonly state = inject(MapStateService);
  private readonly overlay = inject(OverlayStateService);
  private readonly layout = inject(LayoutStateService);

  /** Starts folded on a phone, where the map is small. */
  protected readonly open = signal(!this.layout.isMobile());
  protected readonly animals = computed(() => [...(this.state.eventSummary()?.currentIndividuals ?? [])]);
  protected readonly visibleCount = computed(() => this.animals().filter(animal => !this.isHidden(animal)).length);
  /** Only the arc, line and path layers give each animal its own color. */
  private readonly colored = computed(() => [LayerType.Arc, LayerType.Line, LayerType.Path].includes(this.overlay.currentLayer()));

  protected isHidden(animal: string): boolean {
    return this.state.hiddenIndividuals().has(animal);
  }

  protected swatch(animal: string): string {
    if (!this.colored()) return 'var(--muted-foreground)';
    const [r, g, b] = colorsFor(animal)[0];
    return `rgb(${r} ${g} ${b})`;
  }
}
