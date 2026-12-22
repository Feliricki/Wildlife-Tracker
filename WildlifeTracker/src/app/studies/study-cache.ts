import { readStored, writeStored } from '../services/persistence';
import { Animal } from './animal';

/**
 * What the browser remembers about a study between visits, so reopening a page needs no request for its animals and
 * finds the same animals ticked. Both are kept for a limited number of studies, the least recently used going first.
 */
// Version 2 added the fields of deployments and groups; lists saved before that lack them.
const ANIMALS_KEY = 'wt.animals2';
const SELECTIONS_KEY = 'wt.selections';
const MAX_ANIMAL_LISTS = 8;
const MAX_SELECTIONS = 30;
/** An animal list is trusted for this long; the "Refresh" button asks again sooner. */
export const ANIMALS_MAX_AGE_MS = 3 * 24 * 3_600_000;

interface CachedAnimals {
  savedAt: number;
  animals: Animal[];
}

export interface StoredSelection {
  savedAt: number;
  identifiers: string[];
  sensor?: string;
  /** Dates as yyyy-mm-dd, as the date fields hold them. */
  from?: string;
  to?: string;
}

type Store<T> = Record<string, T>;

/** The animals saved for a study, or null when there are none or they are too old. */
export function readCachedAnimals(studyId: string | number | bigint, now = Date.now()): Animal[] | null {
  const entry = readStored<Store<CachedAnimals>>(ANIMALS_KEY)[String(studyId)];
  if (!entry || typeof entry.savedAt !== 'number' || !Array.isArray(entry.animals)) return null;
  if (now - entry.savedAt > ANIMALS_MAX_AGE_MS || now < entry.savedAt) return null;
  return entry.animals.filter(isAnimal);
}

export function cacheAnimals(studyId: string | number | bigint, animals: readonly Animal[], now = Date.now()): void {
  const all = readStored<Store<CachedAnimals>>(ANIMALS_KEY) as Store<CachedAnimals>;
  all[String(studyId)] = { savedAt: now, animals: [...animals] };
  writeStored(ANIMALS_KEY, newest(all, MAX_ANIMAL_LISTS));
}

export function readSelection(studyId: string | number | bigint): StoredSelection | null {
  const entry = readStored<Store<StoredSelection>>(SELECTIONS_KEY)[String(studyId)];
  if (!entry || !Array.isArray(entry.identifiers)) return null;
  return {
    savedAt: typeof entry.savedAt === 'number' ? entry.savedAt : 0,
    identifiers: entry.identifiers.filter((id): id is string => typeof id === 'string'),
    sensor: typeof entry.sensor === 'string' ? entry.sensor : undefined,
    from: isDay(entry.from) ? entry.from : undefined,
    to: isDay(entry.to) ? entry.to : undefined,
  };
}

export function writeSelection(studyId: string | number | bigint, selection: Omit<StoredSelection, 'savedAt'>, now = Date.now()): void {
  const all = readStored<Store<StoredSelection>>(SELECTIONS_KEY) as Store<StoredSelection>;
  all[String(studyId)] = { ...selection, savedAt: now };
  writeStored(SELECTIONS_KEY, newest(all, MAX_SELECTIONS));
}

/** The ticked identifiers that still exist among the animals. */
export function stillThere(identifiers: readonly string[], animals: readonly Animal[]): Set<string> {
  const known = new Set(animals.map(animal => animal.localIdentifier));
  return new Set(identifiers.filter(id => known.has(id)));
}

function newest<T extends { savedAt: number }>(entries: Store<T>, keep: number): Store<T> {
  return Object.fromEntries(Object.entries(entries).sort(([, a], [, b]) => b.savedAt - a.savedAt).slice(0, keep));
}

function isAnimal(value: unknown): value is Animal {
  return typeof value === 'object' && value !== null && typeof (value as Animal).localIdentifier === 'string';
}

function isDay(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}
