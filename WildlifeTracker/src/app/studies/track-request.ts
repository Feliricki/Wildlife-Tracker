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
