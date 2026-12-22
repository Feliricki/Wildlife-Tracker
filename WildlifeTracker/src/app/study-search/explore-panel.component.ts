import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideChevronDown, lucideChevronRight, lucideX } from '@ng-icons/lucide';
import { HlmButton } from '@spartan-ng/helm/button';
import { ExploreSection, LayoutStateService } from '../services/layout-state.service';
import { MapStateService } from '../services/map-state.service';
import { PANEL_ICONS, PANEL_META } from '../shell/panels';
import { AnimalsPanelComponent } from './animals-panel.component';
import { StudySearchComponent } from './study-search.component';

/**
 * Studies and Animals as one panel in one place. Exactly one of the two halves is open and takes all the height; the other
 * shows only its header, and says what it holds. Nothing changes places when you move between them.
 * Both halves stay in the page while folded, so what was typed or ticked is still there when it opens again.
 */
@Component({
  selector: 'app-explore-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgIcon, HlmButton, StudySearchComponent, AnimalsPanelComponent],
  viewProviders: [provideIcons({ ...PANEL_ICONS, lucideChevronDown, lucideChevronRight, lucideX })],
  host: { class: 'block h-full min-h-0' },
  template: `
    <section class="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border bg-card text-card-foreground shadow-xl shadow-black/25" aria-label="Studies and animals">
      @for (half of halves; track half) {
        <div class="flex min-h-0 flex-col" [class]="meta[half].tint" [class.flex-1]="open(half)" [class.border-t]="half === 'animals'">
          <header class="flex h-11 shrink-0 items-center gap-1 pr-1.5 pl-1.5">
            <button type="button" class="flex min-w-0 flex-1 items-center gap-2 rounded-md px-1.5 py-1 text-left text-sm font-medium hover:bg-accent/50"
              [attr.aria-expanded]="open(half)" [attr.aria-controls]="'explore-' + half" (click)="layout.showSection(half)">
              <span class="wt-tint grid size-6 shrink-0 place-items-center rounded-md" aria-hidden="true"><ng-icon [name]="meta[half].icon" class="text-sm" /></span>
              <span class="shrink-0">{{ meta[half].label }}</span>
              @if (!open(half)) {
                <span class="min-w-0 flex-1 truncate text-xs font-normal text-muted-foreground">{{ summary(half) }}</span>
              }
              <ng-icon [name]="open(half) ? 'lucideChevronDown' : 'lucideChevronRight'" class="ml-auto shrink-0 text-xs text-muted-foreground" />
            </button>
            @if (half === 'studies') {
              <button hlmBtn variant="ghost" size="icon-sm" type="button" aria-label="Close Studies and Animals" (click)="layout.close('explore')">
                <ng-icon name="lucideX" />
              </button>
            }
          </header>
          <div [id]="'explore-' + half" class="min-h-0 flex-1 overflow-y-auto px-3 pb-3" [class.hidden]="!open(half)">
            @if (half === 'studies') { <app-study-search /> } @else { <app-animals-panel /> }
          </div>
        </div>
      }
    </section>
  `,
})
export class ExplorePanelComponent {
  protected readonly layout = inject(LayoutStateService);
  private readonly mapState = inject(MapStateService);
  protected readonly halves: readonly ExploreSection[] = ['studies', 'animals'];
  protected readonly meta = PANEL_META;

  protected open(half: ExploreSection): boolean {
    return this.layout.section() === half;
  }

  private readonly study = computed(() => this.mapState.currentStudy());
  private readonly onMap = computed(() => this.mapState.eventSummary());

  /** What a folded half holds, so it needs no opening to be understood. */
  protected summary(half: ExploreSection): string {
    const study = this.study();
    if (half === 'studies') return study ? study.name : 'Find a study';
    if (!study) return 'No study chosen';
    const events = this.onMap();
    return events ? `${events.numberOfIndividuals} on the map` : 'Choose animals';
  }
}
