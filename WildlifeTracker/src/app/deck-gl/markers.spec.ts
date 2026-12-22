import { describe, expect, it } from 'vitest';
import { computeMarkers } from './markers';
import type { EventPoint } from './track-types';

const at = (individual: string, timestamp: number, x = timestamp): EventPoint => ({ individual, location: [x, 0], timestamp });
const none = new Map();
const kinds = (markers: { kind: string; individual: string }[], individual: string) => markers.filter(m => m.individual === individual).map(m => m.kind);

describe('computeMarkers', () => {
  const points = [at('A', 5), at('A', 1), at('A', 9), at('B', 2), at('B', 4)];

  it('marks the first and last event of each animal, whatever the order', () => {
    const markers = computeMarkers(points, new Set(), null, none);
    expect(markers.find(m => m.individual === 'A' && m.kind === 'start')?.timestamp).toBe(1);
    expect(markers.find(m => m.individual === 'A' && m.kind === 'end')?.timestamp).toBe(9);
    expect(kinds(markers, 'B')).toEqual(['start', 'end']);
  });

  it('marks only an animal that has a single event once', () => {
    expect(kinds(computeMarkers([at('A', 1)], new Set(), null, none), 'A')).toEqual(['end']);
  });

  it('leaves out hidden animals and what is outside the window', () => {
    expect(computeMarkers(points, new Set(['A']), null, none).every(m => m.individual === 'B')).toBe(true);
    const inside = computeMarkers(points, new Set(), [2, 6], none).filter(m => m.individual === 'A');
    expect(inside.map(m => m.timestamp)).toEqual([5]);
  });

  it('puts a death where the animal was last seen before it and drops the end marker', () => {
    const markers = computeMarkers(points, new Set(), null, new Map([['A', { ms: 6, type: 'predation' }]]));
    const death = markers.find(m => m.kind === 'death')!;
    expect(death).toMatchObject({ individual: 'A', timestamp: 6, position: [5, 0], detail: 'predation' });
    // The tag went on reporting after the death, so the end marker stays.
    expect(kinds(markers, 'A')).toEqual(['start', 'death', 'end']);
    const quiet = computeMarkers(points, new Set(), null, new Map([['A', { ms: 9 }]]));
    expect(kinds(quiet, 'A')).toEqual(['start', 'death']);
  });

  it('ignores a death outside the window or before any event', () => {
    expect(kinds(computeMarkers(points, new Set(), [1, 4], new Map([['A', { ms: 8 }]])), 'A')).not.toContain('death');
    expect(kinds(computeMarkers(points, new Set(), null, new Map([['A', { ms: 0 }]])), 'A')).not.toContain('death');
  });

  it('adds the places of birth and tagging, whatever the window, and none for hidden animals', () => {
    const origins = new Map([['A', { birth: [7, 7] as [number, number], tagged: [8, 8] as [number, number] }], ['B', { birth: [9, 9] as [number, number] }]]);
    const markers = computeMarkers(points, new Set(['B']), [2, 6], none, origins);
    expect(kinds(markers, 'A')).toContain('birth');
    expect(kinds(markers, 'A')).toContain('tagged');
    expect(kinds(markers, 'B')).toEqual([]);
  });
});


describe('computeMarkers with a recorded death place', () => {
  it('puts the death where the study says, even with no fix before it', () => {
    const pts = [{ individual: 'A', timestamp: 10, location: [1, 1] }, { individual: 'A', timestamp: 20, location: [2, 2] }] as never;
    const markers = computeMarkers(pts, new Set(), null, new Map([['A', { ms: 5, place: [9, 9] as [number, number] }]]));
    expect(markers.find(m => m.kind === 'death')).toMatchObject({ position: [9, 9], timestamp: 5 });
  });
});
