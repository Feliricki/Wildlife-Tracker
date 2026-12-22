import { describe, expect, it } from 'vitest';
import { buildSuggestionIndex, suggest } from './study-suggestions';

const index = buildSuggestionIndex([
  'Long migration of storks', 'Migration of Eagles', 'Dense local cluster', 'Wolves (Canis lupus) 100%', 'Wolf_pack [north]',
  'Café study', 'Cafe study', 'Antimeridian crossing', 'Migration of Eagles', 'Bat migration',
]);
const names = (text: string, limit?: number) => suggest(index, text, limit).map(s => s.name);

describe('suggest', () => {
  it('finds a piece from the middle of a name, ignoring case', () => {
    expect(names('MERID')).toEqual(['Antimeridian crossing']);
  });

  it('puts names that start with the text first, then words that start with it, then the rest', () => {
    expect(names('mig')).toEqual(['Migration of Eagles', 'Bat migration', 'Long migration of storks']);
    expect(names('ig')).toEqual(['Bat migration', 'Long migration of storks', 'Migration of Eagles']);
  });

  it('lists a name once however often it appears', () => {
    expect(names('eagles')).toEqual(['Migration of Eagles']);
  });

  it('treats special characters as plain text, like the server does', () => {
    expect(names('(canis')).toEqual(['Wolves (Canis lupus) 100%']);
    expect(names('100%')).toEqual(['Wolves (Canis lupus) 100%']);
    expect(names('_pack')).toEqual(['Wolf_pack [north]']);
    expect(names('[no')).toEqual(['Wolf_pack [north]']);
    expect(names('.*')).toEqual([]);
    expect(names('wo_f')).toEqual([]);
  });

  it('keeps accents significant, as the database does', () => {
    expect(names('café')).toEqual(['Café study']);
    expect(names('cafe')).toEqual(['Cafe study']);
  });

  it('keeps spaces the user typed', () => {
    expect(names('long ')).toEqual(['Long migration of storks']);
    expect(names('ng m')).toEqual(['Long migration of storks']);
  });

  it('needs two characters and drops a name that is already fully typed', () => {
    expect(names('m')).toEqual([]);
    expect(names('  ')).toEqual([]);
    expect(names('bat migration')).toEqual([]);
  });

  it('reports where the text sits, for highlighting', () => {
    expect(suggest(index, 'cluster')[0]).toMatchObject({ name: 'Dense local cluster', start: 12, length: 7 });
  });

  it('respects the limit', () => {
    expect(names('o', 3)).toEqual([]);
    expect(names('on', 2)).toHaveLength(2);
  });

  it('stays quick on a catalog of tens of thousands of names', () => {
    const big = buildSuggestionIndex(Array.from({ length: 50_000 }, (_, i) => `Study ${i} of the ${i % 7 === 0 ? 'migration' : 'resident'} animals`));
    const started = performance.now();
    for (let run = 0; run < 20; run++) suggest(big, 'migr');
    expect((performance.now() - started) / 20).toBeLessThan(25);
  });
});
