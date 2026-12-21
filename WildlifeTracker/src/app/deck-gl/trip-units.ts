/** Playback counts time in hours since the start of the data, because a Float32 can't hold milliseconds since 1970. */
export const TRIP_UNIT_MS = 3_600_000;

export function toTripUnits(ms: number, origin: number): number {
  return (ms - origin) / TRIP_UNIT_MS;
}
