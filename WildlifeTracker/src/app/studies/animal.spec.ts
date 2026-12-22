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

describe('mergeAnimals with deployments', () => {
  const deployment = (fields: object) => ({ type: 'deployment' as const, id: 1n, individual_id: 1, ...fields });

  it('adds life stage, condition and where the animal was tagged from its earliest deployment', () => {
    const [animal] = mergeAnimals([individual({ group_id: 'Flock A', birth_hatch_latitude: '10.5', birth_hatch_longitude: '-20' })], [], [
      deployment({ deploy_on_timestamp: '2024-03-01 00:00:00.000', animal_life_stage: 'adult' }),
      deployment({ id: 2n, deploy_on_timestamp: '2024-01-01 00:00:00.000', animal_life_stage: 'juvenile', animal_reproductive_condition: 'breeding', deploy_on_latitude: '1', deploy_on_longitude: '2' }),
    ]);
    expect(animal).toMatchObject({ groupId: 'Flock A', birthPlace: [-20, 10.5], lifeStage: 'juvenile', reproductiveCondition: 'breeding', taggedAt: [2, 1] });
  });

  it('ignores deployments of other animals, empty places and places out of range', () => {
    const [animal] = mergeAnimals([individual({ birth_hatch_latitude: '0', birth_hatch_longitude: '0' })], [], [
      deployment({ individual_id: 99, animal_life_stage: 'adult' }),
      deployment({ individual_id: undefined, animal_life_stage: 'adult' }),
    ]);
    expect(animal.lifeStage).toBeUndefined();
    expect(animal.birthPlace).toBeUndefined();
    expect(mergeAnimals([individual({ birth_hatch_latitude: '95', birth_hatch_longitude: '10' })], [])[0].birthPlace).toBeUndefined();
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
