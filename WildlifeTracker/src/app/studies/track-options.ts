export type EventProfiles =
  "EURING_01" | "EURING_02" | "EURING_03" | "EURING_04";

export interface TrackOptions {
  // studyId: bigint;
  // localIdentifiers: string[];
  // sensorType: string;
  // milliBetweenEvents?: string;
  MaxEventsPerIndividual?: number;
  // minKmBetweenEvents?: number;
  // maxDurationDays?: number;
  // coordinateTrailingDigits?: number;
  /** Unix time in milliseconds. */
  TimestampStart?: number;
  /** Unix time in milliseconds. */
  TimestampEnd?: number;
  Attributes?: string;
  EventProfile?: EventProfiles;
}
