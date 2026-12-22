import type { PickingInfo } from '@deck.gl/core';
import { LayerType } from './layer-type';
import type { Marker } from './markers';
import { parseLayerId } from './layer-factory';
import type { SegmentInfo, TrackStore, TrailInfo } from './track-store';

/** What deck.gl needs to draw a tooltip. The colours come from the theme tokens, so they follow dark and light. */
interface Tooltip {
  html: string;
  className: string;
  style: Record<string, string>;
}

const STYLE: Record<string, string> = {
  backgroundColor: 'var(--tooltip-bg)',
  color: 'var(--tooltip-fg)',
  border: '1px solid var(--tooltip-border)',
  borderRadius: '8px',
  padding: '8px 10px',
  fontFamily: 'var(--font-sans)',
  fontSize: '12px',
  lineHeight: '1.45',
  boxShadow: '0 6px 20px rgb(0 0 0 / 0.35)',
  maxWidth: '280px',
};

/** Returns the tooltip for whatever is under the cursor, or null for nothing. */
export function renderTooltip(info: PickingInfo, store: TrackStore): Tooltip | null {
  if (!info.layer || info.index === -1) return null;
  if (info.layer.id.startsWith('marker-')) return { html: markerHtml(info.object as Marker), className: 'wt-tooltip', style: STYLE };

  const { type, index: chunkIndex } = parseLayerId(info.layer.id);
  const html = tooltipHtml(type, info, chunkIndex, store);
  return html === undefined ? null : { html, className: 'wt-tooltip', style: STYLE };
}

function tooltipHtml(layerType: string, info: PickingInfo, chunkIndex: number, store: TrackStore): string | undefined {
  switch (layerType) {
    case LayerType.Scatterplot:
      return `${title('Event')}${coordinates(info.coordinate?.at(0), info.coordinate?.at(1))}`;
    case LayerType.Path:
    case LayerType.Trips: {
      const trail = store.trail(chunkIndex);
      return trail === undefined ? undefined : trailHtml(trail);
    }
    case LayerType.Contour:
      return undefined; // Like the heatmap, a contour has nothing to say about a single place.
    case LayerType.ScreenGrid:
      return `${title('Events')}<div>${info.object.count}</div>`;
    case LayerType.Heatmap:
      return undefined; // A heatmap cell has nothing worth showing.
    default: {
      const segment = store.segment(chunkIndex, info.index);
      return segment === undefined ? undefined : segmentHtml(segment);
    }
  }
}

function markerHtml(marker: Marker): string {
  const what = { start: 'First event', end: 'Last event', death: marker.detail ? `Died (${marker.detail})` : 'Died', birth: 'Born or hatched here', tagged: 'Tagged here' }[marker.kind];
  const when = Number.isFinite(marker.timestamp) ? `<div style="opacity:.65">${formatTime(marker.timestamp)}</div>` : '';
  return [title(marker.individual), `<div>${escapeHtml(what)}</div>`, when,
    `<div style="margin-top:4px">${coordinates(marker.position[0], marker.position[1])}</div>`].join('');
}

function trailHtml(trail: TrailInfo): string {
  return [
    title(trail.individual),
    row('From', coordinates(trail.from[0], trail.from[1]), formatTime(trail.startMs)),
    row('To', coordinates(trail.to[0], trail.to[1]), formatTime(trail.endMs)),
    `<div style="margin-top:6px;display:grid;grid-template-columns:auto 1fr;gap:2px 10px">`,
    stat('Distance', `${format(trail.distanceKm)} km`),
    stat('Elapsed', formatDuration(trail.endMs - trail.startMs)),
    `</div>`,
  ].join('');
}

function segmentHtml(segment: SegmentInfo): string {
  const hours = (segment.endMs - segment.startMs) / 3_600_000;
  const speed = hours > 0 ? `${format(segment.distanceKm / hours)} km/h` : 'n/a';

  return [
    title(segment.individual),
    row('From', coordinates(segment.from[0], segment.from[1]), formatTime(segment.startMs)),
    row('To', coordinates(segment.to[0], segment.to[1]), formatTime(segment.endMs)),
    `<div style="margin-top:6px;display:grid;grid-template-columns:auto 1fr;gap:2px 10px">`,
    stat('Distance', `${format(segment.distanceKm)} km`),
    stat('Total so far', `${format(segment.distanceTravelledKm)} km`),
    stat('Elapsed', formatDuration(segment.endMs - segment.startMs)),
    stat('Speed', speed),
    ...(segment.groundSpeedMs !== undefined ? [stat('Tag speed', `${format(segment.groundSpeedMs * 3.6)} km/h`)] : []),
    ...(segment.altitudeM !== undefined ? [stat('Altitude', `${format(segment.altitudeM)} m`)] : []),
    `</div>`,
  ].join('');
}

// The animal's name is free text from Movebank, so it is escaped before it goes into HTML.
function title(text: string): string {
  return `<div style="font-weight:500;margin-bottom:4px">${escapeHtml(text)}</div>`;
}

function row(label: string, place: string, time: string): string {
  return `<div style="margin-top:4px"><span style="opacity:.65">${label}</span> ${place}<div style="opacity:.65">${time}</div></div>`;
}

function stat(label: string, value: string): string {
  return `<span style="opacity:.65">${label}</span><span>${value}</span>`;
}

function coordinates(longitude: number | undefined, latitude: number | undefined): string {
  if (longitude === undefined || latitude === undefined) return '';
  const lat = `${Math.abs(latitude).toFixed(4)}° ${latitude >= 0 ? 'N' : 'S'}`;
  const lon = `${Math.abs(longitude).toFixed(4)}° ${longitude >= 0 ? 'E' : 'W'}`;
  return `<span style="font-family:var(--font-mono)">${lat}, ${lon}</span>`;
}

const TIME = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

// Shown in the viewer's own time zone, which the server cannot know.
export function formatTime(milliseconds: number): string {
  return Number.isFinite(milliseconds) ? TIME.format(new Date(milliseconds)) : '';
}

export function formatDuration(milliseconds: number): string {
  const total = Math.max(0, Math.round(milliseconds / 1000));
  const days = Math.floor(total / 86_400);
  const hours = Math.floor((total % 86_400) / 3_600);
  const minutes = Math.floor((total % 3_600) / 60);
  const parts = [days && `${days} d`, hours && `${hours} h`, minutes && `${minutes} min`].filter(Boolean);
  return parts.length > 0 ? parts.join(' ') : `${total} s`;
}

export function format(value: number): string {
  return Number.isFinite(value) ? value.toLocaleString(undefined, { maximumFractionDigits: 2 }) : 'n/a';
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`);
}
