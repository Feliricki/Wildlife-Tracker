import { NonEmptyArray } from "../shared/non-empty-array";
import { TrackOptions } from "./track-options";

// INFO: These interfaces are used to make request to the backend.
// The request is split into the necessary and optional parts.
export interface TrackRequest {
  StudyId: bigint;
  LocalIdentifiers?: NonEmptyArray<string>;
  /**
   * Every animal of the study is selected. The server then names none of them to Movebank (which returns them all), so a large
   * study is neither a long query nor over the per-request limit. The identifiers still say which animals these are.
   */
  AllIndividuals?: boolean;
  SensorType?: string;
  GeometryType?: "point" | "linestring";
  Options: TrackOptions;
}

/** What identifies a request: the same key means the same events would come back. */
export interface RequestParts {
  identifiers: readonly string[];
  sensor?: string | null;
  profile?: string;
  start?: number;
  end?: number;
}

/** The order of the identifiers doesn't matter, so it doesn't change the key. */
export function selectionKey(studyId: string | number | bigint, parts: RequestParts): string {
  return JSON.stringify([
    String(studyId), [...parts.identifiers].sort(), parts.sensor ?? null, parts.profile ?? null, parts.start ?? null, parts.end ?? null,
  ]);
}

export function requestKey(request: TrackRequest): string {
  return selectionKey(request.StudyId, {
    identifiers: request.LocalIdentifiers ?? [],
    sensor: request.SensorType,
    profile: request.Options.EventProfile,
    start: request.Options.TimestampStart,
    end: request.Options.TimestampEnd,
  });
}

/** True when every animal the study lists is among the chosen ones. */
export function selectsEvery(chosen: readonly string[], all: readonly string[]): boolean {
  if (all.length === 0) return false;
  const picked = new Set(chosen);
  return all.every(name => picked.has(name));
}
