import { describe, expect, it } from 'vitest';
import { mergeAnimals, readTimestamp } from './animal';
import type { IndividualJsonDTO } from './json-results/individual-json-dto';

const individual = (fields: Partial<IndividualJsonDTO>): IndividualJsonDTO =>
  ({ type: 'individual', id: 1n, local_identifier: 'A', ...fields });

describe('mergeAnimals', () => {
  it('keeps what Movebank sent and leaves out what it did not', () => {
    const [animal] = mergeAnimals([individual({ nick_name: 'Ace', sex: 'f', number_of_events: '42' })], []);
    expect(animal).toEqual({ localIdentifier: 'A', kind: 'individual', nickName: 'Ace', sex: 'f', eventCount: 42 });
  });

  it('ignores nulls, empty text and values of the wrong type', () => {
    const [animal] = mergeAnimals([individual({ nick_name: null, sex: '  ', taxon_canonical_name: { a: 1 }, number_of_events: 'many' })], []);
    expect(animal).toEqual({ localIdentifier: 'A', kind: 'individual' });
  });

  it('lists each identifier once and falls back to tags when there are no individuals', () => {
    expect(mergeAnimals([individual({}), individual({})], [])).toHaveLength(1);
    expect(mergeAnimals([], [{ type: 'tag', id: 2n, local_identifier: 'T' }])).toEqual([{ localIdentifier: 'T', kind: 'tag' }]);
  });
});

describe('readTimestamp', () => {
  it('reads epoch milliseconds, as a number or as digits', () => {
    expect(readTimestamp(1704067200000)).toBe(1704067200000);
    expect(readTimestamp('1704067200000')).toBe(1704067200000);
  });

  it('reads the Movebank text format as UTC', () => {
    expect(readTimestamp('2024-01-01 00:00:00.000')).toBe(Date.UTC(2024, 0, 1));
    expect(readTimestamp('2024-01-01 00:00:01')).toBe(Date.UTC(2024, 0, 1, 0, 0, 1));
  });

  it('gives undefined for anything else', () => {
    expect(readTimestamp('yesterday')).toBeUndefined();
    expect(readTimestamp(null)).toBeUndefined();
  });
});
