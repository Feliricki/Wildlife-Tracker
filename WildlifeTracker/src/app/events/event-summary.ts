/** When an animal's events begin and end, as Unix milliseconds. */
export interface TimeSpan {
  start: number;
  end: number;
}

/** What the panel needs to know about the events currently on the map. */
export interface EventSummary {
  numberOfEvents: number;
  numberOfIndividuals: number;
  currentIndividuals: Set<string>;
  /** From the first event of anyone to the last, or null when nothing is loaded. */
  timeExtent: TimeSpan | null;
  /** The first and last event of each animal. */
  spans: ReadonlyMap<string, TimeSpan>;
  /** Whether the study records altitude, or the tag's own speed, for any of these events. */
  hasAltitude: boolean;
  hasDeviceSpeed: boolean;
}
