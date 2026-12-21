import type { TimeSpan } from '../events/event-summary';
import type { TimeWindow } from '../deck-gl/time-filter';

/** The window can't be narrowed past this share of everything, so it never collapses to a hairline. */
const MIN_SPAN_SHARE = 0.005;

const length = (extent: TimeSpan) => extent.end - extent.start;
const minSpan = (extent: TimeSpan) => length(extent) * MIN_SPAN_SHARE;
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** Where in the extent a time lies, from 0 to 1. */
export function fractionOf(extent: TimeSpan, time: number): number {
  const total = length(extent);
  return total <= 0 ? 0 : clamp((time - extent.start) / total, 0, 1);
}

/** The time at a position along the extent (0 to 1). */
export function timeAt(extent: TimeSpan, fraction: number): number {
  return extent.start + clamp(fraction, 0, 1) * length(extent);
}

/** The window with its start dragged to `time`. It stops short of the end. */
export function dragStart(extent: TimeSpan, window: TimeWindow, time: number): TimeWindow {
  return [clamp(time, extent.start, window[1] - minSpan(extent)), window[1]];
}

/** The window with its end dragged to `time`. It stops short of the start. */
export function dragEnd(extent: TimeSpan, window: TimeWindow, time: number): TimeWindow {
  return [window[0], clamp(time, window[0] + minSpan(extent), extent.end)];
}

/** The window moved by `delta` milliseconds, keeping its length, and stopping at the edges of the extent. */
export function pan(extent: TimeSpan, window: TimeWindow, delta: number): TimeWindow {
  const span = window[1] - window[0];
  const start = clamp(window[0] + delta, extent.start, extent.end - span);
  return [start, start + span];
}

/** A window from where a drag began to where it is now, or null when that is too small to mean anything (a click). */
export function selectBetween(extent: TimeSpan, from: number, to: number): TimeWindow | null {
  const start = clamp(Math.min(from, to), extent.start, extent.end);
  const end = clamp(Math.max(from, to), extent.start, extent.end);
  return end - start < minSpan(extent) ? null : [start, end];
}

/** A window that covers everything is no window at all, and doesn't need the layers to filter. */
export function effectiveWindow(extent: TimeSpan, window: TimeWindow | null): TimeWindow | null {
  if (window === null) return null;
  return window[0] <= extent.start && window[1] >= extent.end ? null : window;
}

/** Moves one edge by a share of the whole extent, for the keyboard. */
export function nudge(extent: TimeSpan, window: TimeWindow, edge: 'start' | 'end', share: number): TimeWindow {
  const delta = share * length(extent);
  return edge === 'start' ? dragStart(extent, window, window[0] + delta) : dragEnd(extent, window, window[1] + delta);
}
