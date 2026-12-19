import type { TrackRequest } from '../studies/track-request';
import type { StreamFailure } from './deck-overlay.controller';

/** What to tell the user when loading tracks failed: what happened and what they can do about it. */
export function describeFailure(failure: StreamFailure): string {
  switch (failure.reason) {
    case 'connection':
      return "Couldn't reach the server. Check your connection and try again.";
    case 'unauthorized':
      return "You don't have access to this study. Log in, or ask the owner for access on Movebank.";
    case 'rejected':
      return `The request was not accepted: ${failure.detail ?? 'it was not valid'}.`;
    case 'server':
      return "Movebank didn't answer properly. Try again in a moment, or choose fewer animals.";
  }
}

/** What to tell the user when the request worked but nothing matched it. */
export function describeNoEvents(request: TrackRequest | null): string {
  const options = request?.Options;
  const from = options?.TimestampStart;
  const to = options?.TimestampEnd;
  const date = (milliseconds: number) => new Date(milliseconds).toLocaleDateString(undefined, { dateStyle: 'medium', timeZone: 'UTC' });

  if (from !== undefined && to !== undefined && date(from) === date(to)) return `No events on ${date(from)}. Try a wider date range.`;
  if (from !== undefined && to !== undefined) return `No events between ${date(from)} and ${date(to)}. Try a wider date range.`;
  if (from !== undefined) return `No events after ${date(from)}. Try an earlier start date.`;
  if (to !== undefined) return `No events before ${date(to)}. Try a later end date.`;
  if (options?.EventProfile === 'EURING_03') return 'No events in the last 30 days. Try a different way of thinning events.';
  return 'No events found for these animals with this sensor.';
}
