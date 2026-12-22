/** One recorded event of an animal, as it is exported. */
export interface ExportEvent {
  individual: string;
  /** Unix milliseconds. */
  timeMs: number;
  lon: number;
  lat: number;
  altitudeM?: number;
  /** Metres per second, from the tag itself. */
  groundSpeedMs?: number;
}

const COLUMNS = ['individual', 'timestamp', 'longitude', 'latitude', 'altitude_m', 'ground_speed_ms'] as const;

/** A spreadsheet runs text that starts with one of these as a formula, and the names come from anyone who uploaded a study. */
const FORMULA_START = /^[=+\-@\t\r]/;

function field(value: string): string {
  const safe = FORMULA_START.test(value) ? `'${value}` : value;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** The events as CSV, one row each, with ISO (UTC) timestamps. Empty cells where a study doesn't record altitude or speed. */
export function toCsv(events: readonly ExportEvent[]): string {
  const rows = events.map(event => [
    field(event.individual),
    new Date(event.timeMs).toISOString(),
    event.lon.toFixed(6),
    event.lat.toFixed(6),
    event.altitudeM === undefined ? '' : String(Math.round(event.altitudeM * 10) / 10),
    event.groundSpeedMs === undefined ? '' : String(Math.round(event.groundSpeedMs * 100) / 100),
  ].join(','));
  return [COLUMNS.join(','), ...rows].join('\r\n') + '\r\n';
}

/**
 * One LineString per animal, with the time of every vertex in `coordinateProperties.times` (the convention of the
 * common GPS tools). Animals with a single event become a Point. Events are expected in time order within an animal.
 */
export function toGeoJson(events: readonly ExportEvent[]): GeoJSON.FeatureCollection {
  const byAnimal = new Map<string, ExportEvent[]>();
  for (const event of events) {
    const own = byAnimal.get(event.individual);
    if (own) own.push(event); else byAnimal.set(event.individual, [event]);
  }

  const features: GeoJSON.Feature[] = [];
  for (const [individual, own] of byAnimal) {
    const times = own.map(event => new Date(event.timeMs).toISOString());
    const coordinateProperties: Record<string, unknown> = { times };
    if (own.some(event => event.altitudeM !== undefined)) coordinateProperties['altitude_m'] = own.map(event => event.altitudeM ?? null);
    if (own.some(event => event.groundSpeedMs !== undefined)) coordinateProperties['ground_speed_ms'] = own.map(event => event.groundSpeedMs ?? null);

    features.push({
      type: 'Feature',
      properties: { individual, events: own.length, start: times[0], end: times[times.length - 1], coordinateProperties },
      geometry: own.length === 1
        ? { type: 'Point', coordinates: [own[0].lon, own[0].lat] }
        : { type: 'LineString', coordinates: own.map(event => [event.lon, event.lat]) },
    });
  }
  return { type: 'FeatureCollection', features };
}

/** A file name that is safe on every system: the study's name reduced to letters, digits and dashes, and today's date. */
export function exportFileName(studyName: string | undefined, extension: string, today = new Date()): string {
  const base = (studyName ?? 'tracks').normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'tracks';
  return `${base}-${today.toISOString().slice(0, 10)}.${extension}`;
}
