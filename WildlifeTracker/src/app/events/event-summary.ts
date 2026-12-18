/** What the panel needs to know about the events currently on the map. */
export interface EventSummary {
  numberOfEvents: number;
  numberOfIndividuals: number;
  currentIndividuals: Set<string>;
}
