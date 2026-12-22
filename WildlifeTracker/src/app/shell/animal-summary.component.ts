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
          <div><dd class="whitespace-nowrap text-[13px] font-medium tabular-nums">{{ stats.distanceKm | number: '1.0-0' }} km</dd><dt class="text-[10px] text-muted-foreground">travelled</dt></div>
          <div><dd class="whitespace-nowrap text-[13px] font-medium tabular-nums">{{ stats.kmPerDay | number: '1.0-1' }} km</dd><dt class="text-[10px] text-muted-foreground">per day</dt></div>
          <div><dd class="whitespace-nowrap text-[13px] font-medium tabular-nums">{{ stats.maxSpeedKmh | number: '1.0-0' }} km/h</dd><dt class="text-[10px] text-muted-foreground">top speed</dt></div>
        </dl>
        <svg class="mt-2 h-10 w-full" viewBox="0 0 100 24" preserveAspectRatio="none" role="img" [attr.aria-label]="chartLabel()">
          @for (bar of bars(); track $index) {
            <rect [attr.x]="bar.x" [attr.width]="bar.width" [attr.y]="24 - bar.height" [attr.height]="bar.height" rx="0.4" fill="currentColor" class="text-highlight" />
          }
        </svg>
        <p class="text-[10px] text-muted-foreground">Distance over time ({{ barSpan() }} per bar){{ stats.bars.length === 1 ? '' : ', tallest ' + (peak() | number: '1.0-0') + ' km' }}</p>
        @if (stats.altitude; as altitude) {
          <svg class="mt-2 h-10 w-full" viewBox="0 0 100 24" preserveAspectRatio="none" role="img" [attr.aria-label]="altitudeLabel()">
            <path [attr.d]="profile().band" class="text-highlight" fill="currentColor" fill-opacity="0.25" />
            <path [attr.d]="profile().line" class="text-highlight" fill="none" stroke="currentColor" stroke-width="1.2" vector-effect="non-scaling-stroke" stroke-linejoin="round" />
          </svg>
          <p class="text-[10px] text-muted-foreground">
            Height over time: {{ altitude.minM | number: '1.0-0' }} to {{ altitude.maxM | number: '1.0-0' }} m, {{ altitude.meanM | number: '1.0-0' }} m on average
          </p>
        }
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
  /** The mean height as a line and the lowest-to-highest spread as a band, both on one scale from the lowest to the highest reading. */
  protected readonly profile = computed(() => {
    const altitude = this.stats()?.altitude;
    if (!altitude) return { line: '', band: '' };
    const n = altitude.slices.length;
    const low = altitude.minM, range = Math.max(altitude.maxM - low, 1);
    const x = (i: number) => (n === 1 ? 50 : 1 + (i / (n - 1)) * 98);
    const y = (m: number) => 23 - ((m - low) / range) * 22;

    let line = '';
    const upper: string[] = [], lower: string[] = [];
    altitude.slices.forEach((mean, i) => {
      // A slice without a reading breaks the line instead of drawing a false one across the gap.
      if (mean === null) { line += ' '; return; }
      line += `${line.trim() === '' || line.endsWith(' ') ? 'M' : 'L'}${x(i).toFixed(2)} ${y(mean).toFixed(2)}`;
      upper.push(`${x(i).toFixed(2)} ${y(altitude.highs[i]!).toFixed(2)}`);
      lower.unshift(`${x(i).toFixed(2)} ${y(altitude.lows[i]!).toFixed(2)}`);
    });
    const band = upper.length > 1 ? `M${upper.join('L')}L${lower.join('L')}Z` : '';
    return { line: line.trim(), band };
  });
  protected readonly altitudeLabel = computed(() => {
    const altitude = this.stats()?.altitude;
    return altitude ? `Height over time, from ${Math.round(altitude.minM)} to ${Math.round(altitude.maxM)} metres` : '';
  });
  protected readonly barSpan = computed(() => {
    const ms = this.stats()?.barMs ?? DAY_MS;
    return ms >= DAY_MS * 1.5 ? `${Math.round(ms / DAY_MS)} days` : ms >= DAY_MS * 0.9 ? 'a day' : `${Math.max(1, Math.round(ms / 3_600_000))} h`;
  });
  protected readonly chartLabel = computed(() => `Distance travelled per ${this.barSpan()}, ${this.stats()?.bars.length ?? 0} bars`);
}
