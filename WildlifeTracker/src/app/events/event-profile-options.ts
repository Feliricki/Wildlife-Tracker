import { EventProfiles } from '../studies/track-options';

export interface EventProfileOption {
  value: EventProfiles;
  name: string;
}

/** The ways MoveBank can thin out events before returning them. */
export const EVENT_PROFILE_OPTIONS: readonly EventProfileOption[] = [
  { value: 'EURING_01', name: '24 hours between events' },
  { value: 'EURING_02', name: '50 kilometers between events' },
  { value: 'EURING_03', name: 'Last 30 days' },
  { value: 'EURING_04', name: '0.25 degrees movements' },
];
