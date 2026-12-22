import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { AnimalStats } from '../deck-gl/animal-stats';

const DAY_MS = 86_400_000;

/**
 * What an animal did in the time window: how far it went, how fast, and a chart of the distance over time.
 * The chart is a plain SVG: a few dozen bars don't need a charting library.
 */
@Component({
  selector: 'app-animal-summary',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DecimalPipe],
  template: `
    @if (stats(); as stats) {
      <div class="rounded-lg border bg-background/60 p-2" role="group" aria-label="Movement summary">
        <dl class="grid grid-cols-3 gap-2 text-center">
          <div><dd class="text-sm font-medium tabular-nums">{{ stats.distanceKm | number: '1.0-0' }} km</dd><dt class="text-[10px] text-muted-foreground">travelled</dt></div>
          <div><dd class="text-sm font-medium tabular-nums">{{ stats.kmPerDay | number: '1.0-1' }} km</dd><dt class="text-[10px] text-muted-foreground">per day</dt></div>
          <div><dd class="text-sm font-medium tabular-nums">{{ stats.maxSpeedKmh | number: '1.0-0' }} km/h</dd><dt class="text-[10px] text-muted-foreground">top speed</dt></div>
        </dl>
        <svg class="mt-2 h-10 w-full" viewBox="0 0 100 24" preserveAspectRatio="none" role="img" [attr.aria-label]="chartLabel()">
          @for (bar of bars(); track $index) {
            <rect [attr.x]="bar.x" [attr.width]="bar.width" [attr.y]="24 - bar.height" [attr.height]="bar.height" rx="0.4" fill="currentColor" class="text-highlight" />
          }
        </svg>
        <p class="text-[10px] text-muted-foreground">Distance over time ({{ barSpan() }} per bar){{ stats.bars.length === 1 ? '' : ', tallest ' + (peak() | number: '1.0-0') + ' km' }}</p>
      </div>
    } @else {
      <p class="text-muted-foreground">No movement in the time window.</p>
    }
  `,
})
export class AnimalSummaryComponent {
  readonly stats = input.required<AnimalStats | null>();

  protected readonly peak = computed(() => Math.max(0, ...(this.stats()?.bars ?? [])));
  protected readonly bars = computed(() => {
    const bars = this.stats()?.bars ?? [];
    const peak = this.peak();
    const slot = 100 / Math.max(bars.length, 1);
    return bars.map((km, i) => ({ x: i * slot + slot * 0.08, width: slot * 0.84, height: peak > 0 ? Math.max(km > 0 ? 0.8 : 0, (km / peak) * 24) : 0 }));
  });
  protected readonly barSpan = computed(() => {
    const ms = this.stats()?.barMs ?? DAY_MS;
    return ms >= DAY_MS * 1.5 ? `${Math.round(ms / DAY_MS)} days` : ms >= DAY_MS * 0.9 ? 'a day' : `${Math.max(1, Math.round(ms / 3_600_000))} h`;
  });
  protected readonly chartLabel = computed(() => `Distance travelled per ${this.barSpan()}, ${this.stats()?.bars.length ?? 0} bars`);
}
