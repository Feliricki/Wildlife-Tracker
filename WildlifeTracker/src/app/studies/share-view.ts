/**
 * A view as it travels in a link: the study, the animals, how they were asked for, and how they are drawn. Kept apart from
 * the router and the panels so that it can be tested, and so a link made today still opens tomorrow: unknown or damaged
 * parts are ignored one by one rather than failing the whole link.
 */
export interface ShareState {
  study: string;
  /** Every animal of the study, or only these. */
  animals: 'all' | readonly string[];
  profile?: string;
  sensor?: string;
  /** The range the events were asked for, Unix milliseconds. */
  from?: number;
  to?: number;
  /** The time window on the timeline. */
  window?: readonly [number, number];
  layer?: string;
  color?: string;
}

/** Longer than this and the link would break in many chat apps and old browsers, so the animals are left out of it. */
export const MAX_ANIMALS_LENGTH = 1500;

const PROFILES = new Set(['EURING_01', 'EURING_02', 'EURING_03', 'EURING_04']);

/** The parameters of a link for this view. */
export function toShareParams(state: ShareState): Record<string, string> {
  const params: Record<string, string> = { study: state.study };
  if (state.animals === 'all') params['a'] = 'all';
  else {
    const list = state.animals.map(encodeURIComponent).join(',');
    if (list.length > 0 && list.length <= MAX_ANIMALS_LENGTH) params['a'] = list;
  }
  if (state.profile) params['p'] = state.profile;
  if (state.sensor) params['s'] = state.sensor;
  if (state.from !== undefined) params['from'] = String(Math.round(state.from));
  if (state.to !== undefined) params['to'] = String(Math.round(state.to));
  if (state.window) params['w'] = `${Math.round(state.window[0])}-${Math.round(state.window[1])}`;
  if (state.layer) params['layer'] = state.layer;
  if (state.color) params['color'] = state.color;
  return params;
}

/** What a link says, or null when it names no study. Each part that cannot be read is simply missing from the result. */
export function fromShareParams(params: Readonly<Record<string, unknown>>): Partial<ShareState> & { study: string } | null {
  const text = (key: string): string | undefined => (typeof params[key] === 'string' && params[key] !== '' ? (params[key] as string) : undefined);
  const study = text('study');
  if (study === undefined || !/^\d+$/.test(study)) return null;

  const state: Partial<ShareState> & { study: string } = { study };
  const a = text('a');
  if (a === 'all') state.animals = 'all';
  else if (a !== undefined) {
    try {
      state.animals = a.split(',').map(decodeURIComponent).filter(name => name.length > 0);
    } catch {
      // A name that does not decode is a damaged link: the study is still worth opening.
    }
  }
  const profile = text('p');
  if (profile !== undefined && PROFILES.has(profile)) state.profile = profile;
  const sensor = text('s');
  if (sensor !== undefined) state.sensor = sensor;
  const from = number(text('from')), to = number(text('to'));
  if (from !== undefined) state.from = from;
  if (to !== undefined) state.to = to;
  const w = text('w')?.match(/^(-?\d+)-(\d+)$/);
  if (w && Number(w[2]) >= Number(w[1])) state.window = [Number(w[1]), Number(w[2])];
  const layer = text('layer'), color = text('color');
  if (layer !== undefined) state.layer = layer;
  if (color !== undefined) state.color = color;
  return state;
}

function number(value: string | undefined): number | undefined {
  if (value === undefined || !/^-?\d+$/.test(value)) return undefined;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : undefined;
}
