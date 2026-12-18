import { NonEmptyArray } from "../HelperTypes/NonEmptyArray";
import { EventOptions } from "./event-options";

// INFO: These interfaces are used to make request to the backend.
// The request is split into the necessary and optional parts.
export interface EventRequest {
  StudyId: bigint;
  LocalIdentifiers?: NonEmptyArray<string>;
  SensorType?: string;
  GeometryType?: "point" | "linestring";
  Options: EventOptions;
}
