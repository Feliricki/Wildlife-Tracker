import { beforeEach, describe, expect, it } from 'vitest';
import { Animal } from './animal';
import { ANIMALS_MAX_AGE_MS, cacheAnimals, readCachedAnimals, readSelection, stillThere, writeSelection } from './study-cache';
import { requestKey, selectionKey } from './track-request';

const animal = (id: string): Animal => ({ localIdentifier: id, kind: 'individual', sex: 'f', startMs: 5 });

describe('study cache', () => {
  beforeEach(() => localStorage.clear());

  it('gives back the animals that were saved, with everything known about them', () => {
    cacheAnimals(7n, [animal('a'), animal('b')], 1000);
    expect(readCachedAnimals(7n, 2000)).toEqual([animal('a'), animal('b')]);
    expect(readCachedAnimals('7', 2000)).not.toBeNull();
  });

  it('knows nothing of a study it has not seen', () => {
    expect(readCachedAnimals(1, 0)).toBeNull();
  });

  it('forgets animals after a few days, and distrusts a saved time in the future', () => {
    cacheAnimals(7, [animal('a')], 1000);
    expect(readCachedAnimals(7, 1000 + ANIMALS_MAX_AGE_MS)).not.toBeNull();
    expect(readCachedAnimals(7, 1000 + ANIMALS_MAX_AGE_MS + 1)).toBeNull();
    expect(readCachedAnimals(7, 500)).toBeNull();
  });

  it('keeps only the most recent studies', () => {
    for (let id = 1; id <= 10; id++) cacheAnimals(id, [animal('a')], id);
    expect(readCachedAnimals(1, 20)).toBeNull();
    expect(readCachedAnimals(2, 20)).toBeNull();
    expect(readCachedAnimals(10, 20)).not.toBeNull();
  });

  it('survives storage that was edited or broken', () => {
    localStorage.setItem('wt.animals2', '{"7":{"savedAt":"yesterday","animals":3}}');
    localStorage.setItem('wt.selections', '[1,2]');
    expect(readCachedAnimals(7)).toBeNull();
    expect(readSelection(7)).toBeNull();
    localStorage.setItem('wt.animals2', 'not json');
    expect(readCachedAnimals(7)).toBeNull();
  });

  it('drops entries that are not animals', () => {
    localStorage.setItem('wt.animals2', JSON.stringify({ 7: { savedAt: 1, animals: [animal('a'), 5, null, { x: 1 }] } }));
    expect(readCachedAnimals(7, 2)).toEqual([animal('a')]);
  });

  it('remembers what was ticked for each study', () => {
    writeSelection(7, { identifiers: ['a', 'b'], sensor: 'GPS', from: '2024-01-02', to: '2024-02-03' });
    writeSelection(8, { identifiers: ['c'] });
    expect(readSelection(7)).toMatchObject({ identifiers: ['a', 'b'], sensor: 'GPS', from: '2024-01-02', to: '2024-02-03' });
    expect(readSelection(8)?.identifiers).toEqual(['c']);
    expect(readSelection(9)).toBeNull();
  });

  it('ignores a saved date that is not a date', () => {
    localStorage.setItem('wt.selections', JSON.stringify({ 7: { savedAt: 1, identifiers: ['a'], from: 'soon', to: 5 } }));
    expect(readSelection(7)).toMatchObject({ identifiers: ['a'], from: undefined, to: undefined });
  });

  it('keeps only the animals that still exist', () => {
    expect([...stillThere(['a', 'gone', 'b'], [animal('a'), animal('b')])]).toEqual(['a', 'b']);
  });
});

describe('request keys', () => {
  const base = { identifiers: ['b', 'a'], sensor: 'GPS', profile: 'EURING_01', start: 1, end: 2 };

  it('is the same for the same request, whatever the order of the animals', () => {
    expect(selectionKey(7n, base)).toBe(selectionKey('7', { ...base, identifiers: ['a', 'b'] }));
  });

  it('differs when anything that changes the events differs', () => {
    const key = selectionKey(7, base);
    expect(selectionKey(8, base)).not.toBe(key);
    expect(selectionKey(7, { ...base, identifiers: ['a'] })).not.toBe(key);
    expect(selectionKey(7, { ...base, sensor: 'Argos' })).not.toBe(key);
    expect(selectionKey(7, { ...base, profile: 'EURING_02' })).not.toBe(key);
    expect(selectionKey(7, { ...base, start: undefined })).not.toBe(key);
    expect(selectionKey(7, { ...base, end: 3 })).not.toBe(key);
  });

  it('matches between a request and the selection it was made from', () => {
    const request = {
      StudyId: 7n, LocalIdentifiers: ['a', 'b'] as [string, ...string[]], SensorType: 'GPS', GeometryType: 'linestring' as const,
      Options: { EventProfile: 'EURING_01' as const, TimestampStart: 1, TimestampEnd: 2 },
    };
    expect(requestKey(request)).toBe(selectionKey(7n, base));
  });
});
