import { describe, expect, it } from 'vitest';
import { ExportEvent, exportFileName, toCsv, toGeoJson } from './track-export';

const events: ExportEvent[] = [
  { individual: 'A', timeMs: Date.UTC(2024, 0, 1), lon: 10, lat: 20, altitudeM: 100.26, groundSpeedMs: 3.456 },
  { individual: 'A', timeMs: Date.UTC(2024, 0, 2), lon: 11, lat: 21 },
  { individual: 'B', timeMs: Date.UTC(2024, 0, 1), lon: -1.5, lat: 2.25 },
];

describe('toCsv', () => {
  it('writes a header and a row per event, with empty cells for what is not recorded', () => {
    expect(toCsv(events).split('\r\n')).toEqual([
      'individual,timestamp,longitude,latitude,altitude_m,ground_speed_ms',
      'A,2024-01-01T00:00:00.000Z,10.000000,20.000000,100.3,3.46',
      'A,2024-01-02T00:00:00.000Z,11.000000,21.000000,,',
      'B,2024-01-01T00:00:00.000Z,-1.500000,2.250000,,',
      '',
    ]);
  });

  it('quotes names with commas or quotes, and defuses names a spreadsheet would run as a formula', () => {
    const rows = toCsv([
      { individual: 'Smith, "J"', timeMs: 0, lon: 0, lat: 0 },
      { individual: '=HYPERLINK("http://evil")', timeMs: 0, lon: 0, lat: 0 },
    ]).split('\r\n');
    expect(rows[1].startsWith('"Smith, ""J""",')).toBe(true);
    expect(rows[2].startsWith(`"'=HYPERLINK(""http://evil"")",`)).toBe(true);
  });
});

describe('toGeoJson', () => {
  const collection = toGeoJson(events);

  it('makes a line for each animal, with the time of every vertex', () => {
    expect(collection.features).toHaveLength(2);
    const a = collection.features[0];
    expect(a.geometry).toEqual({ type: 'LineString', coordinates: [[10, 20], [11, 21]] });
    expect(a.properties).toMatchObject({ individual: 'A', events: 2, start: '2024-01-01T00:00:00.000Z', end: '2024-01-02T00:00:00.000Z' });
    expect(a.properties!['coordinateProperties'].times).toHaveLength(2);
  });

  it('carries altitude and speed only for animals that have them, with nulls where one event lacks it', () => {
    expect(collection.features[0].properties!['coordinateProperties'].altitude_m).toEqual([100.26, null]);
    expect(collection.features[1].properties!['coordinateProperties'].altitude_m).toBeUndefined();
  });

  it('makes a point of an animal with one event', () => {
    expect(collection.features[1].geometry).toEqual({ type: 'Point', coordinates: [-1.5, 2.25] });
  });
});

describe('exportFileName', () => {
  it('keeps only letters, digits and dashes and adds the date', () => {
    expect(exportFileName('[FAKE] Aquila / chrysaetos (900104)', 'csv', new Date('2026-03-05T12:00:00Z'))).toBe('FAKE-Aquila-chrysaetos-900104-2026-03-05.csv');
    expect(exportFileName(undefined, 'geojson', new Date('2026-03-05T12:00:00Z'))).toBe('tracks-2026-03-05.geojson');
    expect(exportFileName('///', 'csv', new Date('2026-03-05T12:00:00Z'))).toBe('tracks-2026-03-05.csv');
  });
});
