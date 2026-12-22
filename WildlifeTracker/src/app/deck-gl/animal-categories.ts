import { Animal, normalizeSex } from '../studies/animal';

/** The ways animals can be sorted into groups, by something Movebank may or may not know about them. */
export type Category = 'sex' | 'taxon' | 'group' | 'lifeStage' | 'condition';

/** The animals Movebank knows nothing about under a category share this key. */
export const UNKNOWN = 'unknown';

/** What an animal is called under a category (as Movebank wrote it, lower-cased where case is no information), or 'unknown'. */
export function categoryOf(animal: Animal | undefined, category: Category): string {
  switch (category) {
    case 'sex': return normalizeSex(animal?.sex);
    case 'taxon': return animal?.taxon ?? UNKNOWN;
    case 'group': return animal?.groupId ?? UNKNOWN;
    case 'lifeStage': return animal?.lifeStage?.toLowerCase() ?? UNKNOWN;
    case 'condition': return animal?.reproductiveCondition?.toLowerCase() ?? UNKNOWN;
  }
}

/** Sex and species are always offered; the others only when some animal on the map has the field, so nobody is offered an empty choice. */
export function categoriesAvailable(details: ReadonlyMap<string, Animal>): ReadonlySet<Category> {
  const available = new Set<Category>(['sex', 'taxon']);
  for (const animal of details.values()) {
    if (animal.groupId !== undefined) available.add('group');
    if (animal.lifeStage !== undefined) available.add('lifeStage');
    if (animal.reproductiveCondition !== undefined) available.add('condition');
  }
  return available;
}

/** The values found under a category, in a steady order (so a value keeps its color), without the unknown one. */
export function valuesOf(details: ReadonlyMap<string, Animal>, category: Category): string[] {
  const found = new Set<string>();
  for (const animal of details.values()) {
    const value = categoryOf(animal, category);
    if (value !== UNKNOWN) found.add(value);
  }
  return [...found].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

/** First letter capitalised, for a label. */
export function titled(value: string): string {
  return value === '' ? value : value[0].toUpperCase() + value.slice(1);
}
