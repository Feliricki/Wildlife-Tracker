import { Animal, normalizeSex } from '../studies/animal';

export type GroupBy = 'none' | 'sex' | 'taxon';
export type SortBy = 'name' | 'start' | 'events';

export const GROUP_OPTIONS: readonly { value: GroupBy; label: string }[] = [
  { value: 'none', label: 'No groups' },
  { value: 'sex', label: 'By sex' },
  { value: 'taxon', label: 'By species' },
];

export const SORT_OPTIONS: readonly { value: SortBy; label: string }[] = [
  { value: 'name', label: 'Name' },
  { value: 'start', label: 'First seen' },
  { value: 'events', label: 'Most events' },
];

export interface LegendGroup {
  key: string;
  /** Empty for the single group of "No groups". */
  label: string;
  animals: string[];
}

const SEX_ORDER = ['female', 'male', 'unknown'];

/** Sorts and groups the animals on the map. Animals Movebank told us nothing about sort last and share an "Unknown" group. */
export function buildLegend(
  animals: readonly string[],
  details: ReadonlyMap<string, Animal>,
  groupBy: GroupBy,
  sortBy: SortBy,
): LegendGroup[] {
  const compare = comparator(details, sortBy);
  const sorted = [...animals].sort(compare);
  if (groupBy === 'none') return [{ key: '', label: '', animals: sorted }];

  const groups = new Map<string, string[]>();
  for (const animal of sorted) {
    const key = groupKey(details.get(animal), groupBy);
    const members = groups.get(key);
    if (members) members.push(animal);
    else groups.set(key, [animal]);
  }

  const keys = [...groups.keys()].sort((a, b) => {
    if (groupBy === 'sex') return SEX_ORDER.indexOf(a) - SEX_ORDER.indexOf(b);
    if (a === 'unknown') return 1;
    if (b === 'unknown') return -1;
    return a.localeCompare(b);
  });
  return keys.map(key => ({ key, label: groupLabel(key, groupBy), animals: groups.get(key)! }));
}

function groupKey(animal: Animal | undefined, groupBy: GroupBy): string {
  if (groupBy === 'sex') return normalizeSex(animal?.sex);
  return animal?.taxon ?? 'unknown';
}

function groupLabel(key: string, groupBy: GroupBy): string {
  if (key === 'unknown') return groupBy === 'sex' ? 'Unknown sex' : 'Unknown species';
  return groupBy === 'sex' ? key[0].toUpperCase() + key.slice(1) : key;
}

function comparator(details: ReadonlyMap<string, Animal>, sortBy: SortBy): (a: string, b: string) => number {
  const byName = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
  if (sortBy === 'name') return byName;

  const value = (id: string): number | undefined => {
    const animal = details.get(id);
    return sortBy === 'start' ? animal?.startMs : animal?.eventCount;
  };
  return (a, b) => {
    const left = value(a), right = value(b);
    if (left === undefined && right === undefined) return byName(a, b);
    if (left === undefined) return 1;
    if (right === undefined) return -1;
    // Earliest first for dates, biggest first for counts.
    const order = sortBy === 'start' ? left - right : right - left;
    return order || byName(a, b);
  };
}
