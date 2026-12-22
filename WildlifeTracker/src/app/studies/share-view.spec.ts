import { describe, expect, it } from 'vitest';
import { MAX_ANIMALS_LENGTH, fromShareParams, toShareParams } from './share-view';

const roundTrip = (state: Parameters<typeof toShareParams>[0]) => {
  // What the address does to a value: it is encoded once on the way out and decoded once on the way in.
  const url = new URLSearchParams(toShareParams(state));
  return fromShareParams(Object.fromEntries(url));
};

describe('share view', () => {
  it('carries the whole view and reads it back', () => {
    const state = {
      study: '900001', animals: ['Alexandrea-001', 'Hal-004'] as readonly string[], profile: 'EURING_02', sensor: 'GPS',
      from: 1_700_000_000_000, to: 1_710_000_000_000, window: [1_701_000_000_000, 1_705_000_000_000] as const, layer: 'TripsLayer', color: 'altitude',
    };
    expect(roundTrip(state)).toEqual(state);
  });

  it('keeps names with commas, spaces and unusual characters apart', () => {
    const animals = ['Smith, J. (2019)', 'a&b=c', 'Zoë 100%', 'x,y'];
    expect(roundTrip({ study: '1', animals })?.animals).toEqual(animals);
  });

  it('says "all" instead of listing every animal', () => {
    expect(toShareParams({ study: '5', animals: 'all' })['a']).toBe('all');
    expect(roundTrip({ study: '5', animals: 'all' })?.animals).toBe('all');
  });

  it('leaves the animals out of a link they would make too long', () => {
    const many = Array.from({ length: 400 }, (_, i) => `animal-number-${i}`);
    expect(JSON.stringify(toShareParams({ study: '5', animals: many })).length).toBeLessThan(MAX_ANIMALS_LENGTH);
    expect(toShareParams({ study: '5', animals: many })['a']).toBeUndefined();
  });

  it('ignores the parts it cannot read and keeps the rest', () => {
    const read = fromShareParams({ study: '12', p: 'EURING_99', from: 'soon', w: '20-10', a: '%E0%A4%A', layer: 'ArcLayer' });
    expect(read).toEqual({ study: '12', layer: 'ArcLayer' });
  });

  it('needs a study', () => {
    expect(fromShareParams({ a: 'all' })).toBeNull();
    expect(fromShareParams({ study: 'abc' })).toBeNull();
    expect(fromShareParams({ study: ['1', '2'] })).toBeNull();
  });
});
