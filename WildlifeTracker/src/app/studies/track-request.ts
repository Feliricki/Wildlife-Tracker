import { NonEmptyArray } from "../shared/non-empty-array";
import { TrackOptions } from "./track-options";

// INFO: These interfaces are used to make request to the backend.
// The request is split into the necessary and optional parts.
export interface TrackRequest {
  StudyId: bigint;
  LocalIdentifiers?: NonEmptyArray<string>;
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
