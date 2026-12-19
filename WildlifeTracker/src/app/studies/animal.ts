import type { IndividualJsonDTO } from './json-results/individual-json-dto';
import type { TagJsonDTO } from './json-results/tag-json-dto';

/** One row in the list of animals of a study. MoveBank lists them as individuals and as tags. */
export interface Animal {
  localIdentifier: string;
  kind: 'individual' | 'tag';
}

/**
 * The animals of a study. Almost every individual wears a tag, so listing both would show each animal twice
 * (a study of 8 animals would have 16 rows). Individuals are therefore the list, and tags only stand in for
 * a study whose individuals have no identifiers at all. Entries without an identifier are dropped, and an
 * identifier is listed once.
 */
export function mergeAnimals(individuals: readonly IndividualJsonDTO[], tags: readonly TagJsonDTO[]): Animal[] {
  const byIdentifier = new Map<string, Animal>();

  for (const { local_identifier } of individuals) {
    if (local_identifier) byIdentifier.set(local_identifier, { localIdentifier: local_identifier, kind: 'individual' });
  }
  if (byIdentifier.size > 0) return [...byIdentifier.values()];

  for (const { local_identifier } of tags) {
    if (local_identifier) byIdentifier.set(local_identifier, { localIdentifier: local_identifier, kind: 'tag' });
  }
  return [...byIdentifier.values()];
}
