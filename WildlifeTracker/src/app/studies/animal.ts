import type { IndividualJsonDTO } from './json-results/individual-json-dto';
import type { TagJsonDTO } from './json-results/tag-json-dto';
import type { DeploymentJsonDTO } from './json-results/deployment-json-dto';

/** One row in the list of animals of a study. MoveBank lists them as individuals and as tags. */
export interface Animal {
  localIdentifier: string;
  kind: 'individual' | 'tag';
  /** Everything below is optional: Movebank sends what it has for each animal, and tags carry none of it. */
  nickName?: string;
  sex?: string;
  taxon?: string;
  /** First and last event of the animal, as Unix milliseconds. */
  startMs?: number;
  endMs?: number;
  eventCount?: number;
  /** How many tags it has carried; more than one means it was re-tagged. */
  deploymentCount?: number;
  mortalityMs?: number;
  mortalityType?: string;
  /** Where it died, when the study records that. */
  mortalityPlace?: [longitude: number, latitude: number];
  /** The herd, flock or pack Movebank files the animal under. */
  groupId?: string;
  /** From the animal's deployment: how old it was and whether it was breeding when tagged. */
  lifeStage?: string;
  reproductiveCondition?: string;
  /** Where the animal was born or hatched, and where it was tagged, as [longitude, latitude]. */
  birthPlace?: [number, number];
  taggedAt?: [number, number];
}

/** A coordinate from text or a number, or undefined when it is missing or outside the range. */
export function readCoordinate(value: unknown, limit: number): number | undefined {
  const number = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  return typeof number === 'number' && Number.isFinite(number) && Math.abs(number) <= limit ? number : undefined;
}

function readPlace(longitude: unknown, latitude: unknown): [number, number] | undefined {
  const lon = readCoordinate(longitude, 180), lat = readCoordinate(latitude, 90);
  // Movebank files an empty place as 0, 0 more often than as nothing.
  return lon === undefined || lat === undefined || (lon === 0 && lat === 0) ? undefined : [lon, lat];
}

/** Text from Movebank, or undefined when it is missing, empty or not text. Numbers are accepted as text. */
export function readText(value: unknown): string | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (typeof value !== 'string') return undefined;
  const text = value.trim();
  return text === '' ? undefined : text;
}

/** A count that may arrive as a number or as numeric text. */
export function readCount(value: unknown): number | undefined {
  const number = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  return typeof number === 'number' && Number.isInteger(number) && number >= 0 ? number : undefined;
}

/**
 * A moment as Unix milliseconds. Movebank writes either epoch milliseconds (as a number or as digits) or
 * "yyyy-MM-dd HH:mm:ss.fff" in UTC. Anything else is undefined.
 */
export function readTimestamp(value: unknown): number | undefined {
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value !== 'string') return undefined;
  const text = value.trim();
  if (/^-?\d+$/.test(text)) return Number(text);
  const match = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})(\.\d{1,3})?$/.exec(text);
  if (!match) return undefined;
  const parsed = Date.parse(`${match[1]}T${match[2]}${(match[3] ?? '.000').padEnd(4, '0')}Z`);
  return Number.isNaN(parsed) ? undefined : parsed;
}

function toAnimal(individual: IndividualJsonDTO, localIdentifier: string): Animal {
  const animal: Animal = { localIdentifier, kind: 'individual' };
  const details: Partial<Animal> = {
    nickName: readText(individual.nick_name),
    sex: readText(individual.sex),
    taxon: readText(individual.taxon_canonical_name),
    startMs: readTimestamp(individual.timestamp_start),
    endMs: readTimestamp(individual.timestamp_end),
    eventCount: readCount(individual.number_of_events),
    deploymentCount: readCount(individual.number_of_deployments),
    mortalityMs: readTimestamp(individual.mortality_date),
    mortalityType: readText(individual.mortality_type),
    mortalityPlace: readPlace(individual.mortality_longitude, individual.mortality_latitude),
    groupId: readText(individual.group_id),
    birthPlace: readPlace(individual.birth_hatch_longitude, individual.birth_hatch_latitude),
  };
  // Only what is known, so a missing field is absent rather than an explicit undefined.
  for (const [key, value] of Object.entries(details)) if (value !== undefined) (animal as unknown as Record<string, unknown>)[key] = value;
  return animal;
}

/**
 * The animals of a study. Almost every individual wears a tag, so listing both would show each animal twice
 * (a study of 8 animals would have 16 rows). Individuals are therefore the list, and tags only stand in for
 * a study whose individuals have no identifiers at all. Entries without an identifier are dropped, and an
 * identifier is listed once.
 */
export function mergeAnimals(individuals: readonly IndividualJsonDTO[], tags: readonly TagJsonDTO[], deployments: readonly DeploymentJsonDTO[] = []): Animal[] {
  const byIdentifier = new Map<string, Animal>();
  const deployed = firstDeployments(deployments);

  for (const individual of individuals) {
    const identifier = readText(individual.local_identifier);
    if (!identifier) continue;
    const animal = toAnimal(individual, identifier);
    const deployment = deployed.get(String(individual.id));
    if (deployment !== undefined) {
      const lifeStage = readText(deployment.animal_life_stage);
      const condition = readText(deployment.animal_reproductive_condition);
      const taggedAt = readPlace(deployment.deploy_on_longitude, deployment.deploy_on_latitude);
      if (lifeStage !== undefined) animal.lifeStage = lifeStage;
      if (condition !== undefined) animal.reproductiveCondition = condition;
      if (taggedAt !== undefined) animal.taggedAt = taggedAt;
    }
    byIdentifier.set(identifier, animal);
  }
  if (byIdentifier.size > 0) return [...byIdentifier.values()];

  for (const { local_identifier } of tags) {
    if (local_identifier) byIdentifier.set(local_identifier, { localIdentifier: local_identifier, kind: 'tag' });
  }
  return [...byIdentifier.values()];
}

/**
 * The deployment to read for each animal (by individual id): the earliest, since that is when it was tagged. An animal may
 * have several, and a later one often leaves fields empty, so a field the earliest lacks is not borrowed from another.
 */
function firstDeployments(deployments: readonly DeploymentJsonDTO[]): Map<string, DeploymentJsonDTO> {
  const first = new Map<string, DeploymentJsonDTO>();
  const started = (deployment: DeploymentJsonDTO) => readTimestamp(deployment.deploy_on_timestamp) ?? Infinity;
  for (const deployment of deployments) {
    const owner = readText(deployment.individual_id);
    if (owner === undefined) continue;
    const known = first.get(owner);
    if (known === undefined || started(deployment) < started(known)) first.set(owner, deployment);
  }
  return first;
}

export type Sex = 'female' | 'male' | 'unknown';

/** Movebank writes the sex as "f", "female", "m", "male", "u", or anything else; this sorts it into three. */
export function normalizeSex(value: string | undefined): Sex {
  const first = value?.trim().toLowerCase()[0];
  if (first === 'f') return 'female';
  if (first === 'm') return 'male';
  return 'unknown';
}
