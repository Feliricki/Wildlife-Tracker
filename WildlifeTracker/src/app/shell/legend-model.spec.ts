import { describe, expect, it } from 'vitest';
import type { Animal } from '../studies/animal';
import { buildLegend } from './legend-model';

const animal = (localIdentifier: string, extra: Partial<Animal> = {}): Animal => ({ localIdentifier, kind: 'individual', ...extra });
const details = new Map<string, Animal>([
  ['b2', animal('b2', { sex: 'm', taxon: 'Grus grus', startMs: 300, eventCount: 5 })],
  ['b10', animal('b10', { sex: 'female', taxon: 'Grus grus', startMs: 100, eventCount: 50 })],
  ['a1', animal('a1', { taxon: 'Ciconia ciconia', eventCount: 20 })],
]);
const ids = ['b2', 'b10', 'a1'];

describe('buildLegend', () => {
  it('sorts names the way a person counts', () => {
    expect(buildLegend(ids, details, 'none', 'name')[0].animals).toEqual(['a1', 'b2', 'b10']);
  });

  it('sorts by first seen with unknown dates last, and by most events', () => {
    expect(buildLegend(ids, details, 'none', 'start')[0].animals).toEqual(['b10', 'b2', 'a1']);
    expect(buildLegend(ids, details, 'none', 'events')[0].animals).toEqual(['b10', 'a1', 'b2']);
  });

  it('groups by sex in a fixed order with unknown last', () => {
    const groups = buildLegend(ids, details, 'sex', 'name');
    expect(groups.map(group => [group.label, group.animals])).toEqual([
      ['Female', ['b10']], ['Male', ['b2']], ['Unknown sex', ['a1']],
    ]);
  });

  it('groups by species and puts animals without one under unknown', () => {
    const groups = buildLegend([...ids, 'c'], details, 'taxon', 'name');
    expect(groups.map(group => group.label)).toEqual(['Ciconia ciconia', 'Grus grus', 'Unknown species']);
  });
});
