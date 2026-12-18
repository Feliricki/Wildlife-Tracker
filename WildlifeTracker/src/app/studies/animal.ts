import type { IndividualJsonDTO } from './json-results/individual-json-dto';
import type { TagJsonDTO } from './json-results/tag-json-dto';

/** One row in the list of animals of a study. MoveBank lists them as individuals and as tags. */
export interface Animal {
  localIdentifier: string;
  kind: 'individual' | 'tag';
}

/**
 * Individuals first, then tags. Entries without an identifier are dropped, and an identifier is listed once
 * (as an individual if both lists have it), because it would otherwise be requested twice.
 */
export function mergeAnimals(individuals: readonly IndividualJsonDTO[], tags: readonly TagJsonDTO[]): Animal[] {
  const byIdentifier = new Map<string, Animal>();

  for (const { local_identifier } of individuals) {
    if (local_identifier) byIdentifier.set(local_identifier, { localIdentifier: local_identifier, kind: 'individual' });
  }
  for (const { local_identifier } of tags) {
    if (local_identifier && !byIdentifier.has(local_identifier)) {
      byIdentifier.set(local_identifier, { localIdentifier: local_identifier, kind: 'tag' });
    }
  }
  return [...byIdentifier.values()];
}
