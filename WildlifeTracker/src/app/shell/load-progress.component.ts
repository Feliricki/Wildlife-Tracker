import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { HlmSpinner } from '@spartan-ng/helm/spinner';
import { MapStateService } from '../services/map-state.service';

/** Shows that events are on their way: first while the server fetches them, then how much has arrived. */
@Component({
  selector: 'app-load-progress',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HlmSpinner],
  template: `
    @if (mapState.streamStatus() === 'streaming') {
      <div class="w-56 rounded-xl border bg-card px-3 py-2 text-xs shadow-xl shadow-black/25" role="status" aria-live="polite">
        <div class="flex items-center gap-2">
          <hlm-spinner class="size-3.5" />
          <span>{{ percent() === null ? 'Fetching events from Movebank' : 'Loading tracks ' + percent() + '%' }}</span>
        </div>
        <div class="mt-1.5 h-1 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Loading tracks"
          [attr.aria-valuenow]="percent()" aria-valuemin="0" aria-valuemax="100">
          <div class="h-full rounded-full bg-highlight transition-[width] duration-200"
            [class.animate-pulse]="percent() === null" [style.width.%]="percent() ?? 100" [class.opacity-40]="percent() === null"></div>
        </div>
      </div>
    }
  `,
})
export class LoadProgressComponent {
  protected readonly mapState = inject(MapStateService);
  protected readonly percent = computed(() => {
    const progress = this.mapState.streamProgress();
    return progress === null ? null : Math.round(progress * 100);
  });
}
