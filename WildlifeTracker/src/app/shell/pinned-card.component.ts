import { ChangeDetectionStrategy, Component, computed, HostListener, inject } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideX } from '@ng-icons/lucide';
import { format, formatDuration, formatTime } from '../deck-gl/tooltip';
import { MapStateService } from '../services/map-state.service';

interface Row { label: string; value: string; detail?: string }

/** Describes the segment (or stretch of track) the user clicked, until it is closed. */
@Component({
  selector: 'app-pinned-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgIcon],
  providers: [provideIcons({ lucideX })],
  template: `
    @if (card(); as card) {
      <section class="w-64 rounded-xl border bg-popover/95 p-3 text-xs text-popover-foreground shadow-lg backdrop-blur" aria-label="Selected segment">
        <header class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <p class="truncate text-sm font-medium">{{ card.title }}</p>
            <p class="text-muted-foreground">{{ card.subtitle }}</p>
          </div>
          <button type="button" class="rounded p-1 text-muted-foreground hover:bg-accent" aria-label="Close" (click)="close()">
            <ng-icon name="lucideX" size="14" />
          </button>
        </header>
        <dl class="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
          @for (row of card.rows; track row.label) {
            <dt class="text-muted-foreground">{{ row.label }}</dt>
            <dd class="text-right">{{ row.value }}@if (row.detail) { <span class="block text-muted-foreground">{{ row.detail }}</span> }</dd>
          }
        </dl>
      </section>
    }
  `,
})
export class PinnedCardComponent {
  private readonly mapState = inject(MapStateService);

  protected readonly card = computed(() => {
    const pinned = this.mapState.pinned();
    if (pinned === null) return null;
    if (pinned.kind === 'trail') {
      const { trail } = pinned;
      return {
        title: trail.individual,
        subtitle: 'Stretch of track',
        rows: [
          { label: 'From', value: place(trail.from), detail: formatTime(trail.startMs) },
          { label: 'To', value: place(trail.to), detail: formatTime(trail.endMs) },
          { label: 'Distance', value: `${format(trail.distanceKm)} km` },
          { label: 'Elapsed', value: formatDuration(trail.endMs - trail.startMs) },
        ] satisfies Row[],
      };
    }
    const { segment } = pinned;
    const hours = (segment.endMs - segment.startMs) / 3_600_000;
    return {
      title: segment.individual,
      subtitle: 'Segment',
      rows: [
        { label: 'From', value: place(segment.from), detail: formatTime(segment.startMs) },
        { label: 'To', value: place(segment.to), detail: formatTime(segment.endMs) },
        { label: 'Distance', value: `${format(segment.distanceKm)} km` },
        { label: 'Elapsed', value: formatDuration(segment.endMs - segment.startMs) },
        { label: 'Speed', value: hours > 0 ? `${format(segment.distanceKm / hours)} km/h` : 'n/a' },
        ...(segment.groundSpeedMs !== undefined ? [{ label: 'Tag speed', value: `${format(segment.groundSpeedMs * 3.6)} km/h` }] : []),
        ...(segment.altitudeM !== undefined ? [{ label: 'Altitude', value: `${format(segment.altitudeM)} m` }] : []),
        { label: 'Total so far', value: `${format(segment.distanceTravelledKm)} km` },
      ] satisfies Row[],
    };
  });

  protected close(): void {
    this.mapState.setPinned(null);
  }

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    if (this.mapState.pinned() !== null) this.close();
  }
}

function place([longitude, latitude]: [number, number]): string {
  return `${Math.abs(latitude).toFixed(3)}° ${latitude >= 0 ? 'N' : 'S'}, ${Math.abs(longitude).toFixed(3)}° ${longitude >= 0 ? 'E' : 'W'}`;
}
