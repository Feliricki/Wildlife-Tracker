import { describe, expect, it } from 'vitest';
import type { Animal } from '../studies/animal';
import { categoriesAvailable, categoryOf, valuesOf } from './animal-categories';
import { groupKey, makeColorResolver } from './color-by';

const animals = (list: Partial<Animal>[]) => new Map(list.map((a, i) => [`A${i}`, { localIdentifier: `A${i}`, kind: 'individual', ...a } as Animal]));

describe('animal categories', () => {
  it('only offers the categories that some animal has a value for', () => {
    expect([...categoriesAvailable(animals([{}]))].sort()).toEqual(['sex', 'taxon']);
    expect(categoriesAvailable(animals([{ groupId: 'x' }, { lifeStage: 'adult' }])).has('group')).toBe(true);
    expect(categoriesAvailable(animals([{ groupId: 'x' }, { lifeStage: 'adult' }])).has('lifeStage')).toBe(true);
    expect(categoriesAvailable(animals([{ groupId: 'x' }])).has('condition')).toBe(false);
  });

  it('files an animal with nothing under unknown, and ignores the case of life stages', () => {
    expect(categoryOf(undefined, 'group')).toBe('unknown');
    expect(categoryOf({ localIdentifier: 'a', kind: 'individual', lifeStage: 'Adult' }, 'lifeStage')).toBe('adult');
    expect(valuesOf(animals([{ lifeStage: 'Adult' }, { lifeStage: 'adult' }, { lifeStage: 'juvenile' }, {}]), 'lifeStage')).toEqual(['adult', 'juvenile']);
  });

  it('gives each value its own color, the same for every animal of it, and gray for the unknown', () => {
    const details = animals([{ groupId: 'North' }, { groupId: 'South' }, { groupId: 'North' }, {}]);
    const colorOf = makeColorResolver('group', details, new Map());
    expect(colorOf('A0')).toEqual(colorOf('A2'));
    expect(colorOf('A0')).not.toEqual(colorOf('A1'));
    expect(colorOf('A3')[0].slice(0, 3)).toEqual([148, 163, 184]);
    expect(groupKey('group', details).map(entry => entry.label)).toEqual(['North', 'South']);
  });
});
