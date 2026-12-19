import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { ThemeService } from './theme.service';

export type Basemap = 'dark' | 'standard' | 'satellite' | 'outdoors';

export const BASEMAPS: readonly { id: Basemap; label: string; swatch: string }[] = [
  { id: 'dark', label: 'Dark', swatch: '#0f1a1d' },
  { id: 'standard', label: 'Standard', swatch: '#cfd8d2' },
  { id: 'satellite', label: 'Satellite', swatch: '#34452f' },
  { id: 'outdoors', label: 'Outdoors', swatch: '#b9c79a' },
];

/** The dark basemap comes as four styles: labels and terrain are baked into each. */
const DARK = {
  labelsTerrain: 'mapbox://styles/feliricki/ce1gd8g0c62uwof1q7vy9tn4h',
  labels: 'mapbox://styles/feliricki/cr32pyhdic4lvnjldkzuoyh90',
  plain: 'mapbox://styles/feliricki/ckndvjf0z5tskztdc0le5bajc',
  terrain: 'mapbox://styles/feliricki/ckvqlhygk152gr8322ur9zq4z',
};

/** The other basemaps come with and without labels; their terrain is switched on at run time. */
const STYLES: Record<Exclude<Basemap, 'dark'>, { labels: string; plain: string }> = {
  standard: {
    labels: 'mapbox://styles/feliricki/cltqf12yx00p301p5dq5hcmiv',
    plain: 'mapbox://styles/feliricki/cltt2y3nr00kb01pb678qbtwo',
  },
  satellite: {
    labels: 'mapbox://styles/feliricki/cltqh2rpe031p01qee1x69a67',
    plain: 'mapbox://styles/feliricki/cltt4rrni00up01qjhe4t8yob',
  },
  outdoors: {
    labels: 'mapbox://styles/feliricki/cltqgt2be027701qpeui970ly',
    plain: 'mapbox://styles/feliricki/cltt51mik00uw01qjfpnfcm6s',
  },
};

const STORAGE_KEY = 'wt.map';

interface Stored {
  basemap?: Basemap;
  labels?: boolean;
  terrain?: boolean;
}

/**
 * Which basemap the map shows. The theme picks the basemap (dark or standard) until the user chooses one
 * themselves; after that their choice is kept. Labels and terrain are remembered too.
 */
@Injectable({ providedIn: 'root' })
export class MapStyleService {
  private readonly theme = inject(ThemeService);
  private readonly stored = readStored();

  /** The user's own pick, or null while the theme decides. */
  private readonly chosen = signal<Basemap | null>(this.stored.basemap ?? null);
  readonly labels = signal(this.stored.labels ?? true);
  readonly terrain = signal(this.stored.terrain ?? true);

  readonly basemap = computed<Basemap>(() => this.chosen() ?? (this.theme.resolved() === 'dark' ? 'dark' : 'standard'));

  /** True when terrain and labels are part of the style itself, so the map must not apply them again. */
  readonly bakedIn = computed(() => this.basemap() === 'dark');

  readonly styleUrl = computed(() => {
    const basemap = this.basemap();
    const labels = this.labels();
    if (basemap === 'dark') {
      if (labels) return this.terrain() ? DARK.labelsTerrain : DARK.labels;
      return this.terrain() ? DARK.terrain : DARK.plain;
    }
    return labels ? STYLES[basemap].labels : STYLES[basemap].plain;
  });

  constructor() {
    effect(() => {
      const value: Stored = { basemap: this.chosen() ?? undefined, labels: this.labels(), terrain: this.terrain() };
      untracked(() => {
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
        } catch {
          // Not saved; fine.
        }
      });
    });
  }

  selectBasemap(basemap: Basemap): void {
    this.chosen.set(basemap);
  }

  setLabels(labels: boolean): void {
    this.labels.set(labels);
  }

  setTerrain(terrain: boolean): void {
    this.terrain.set(terrain);
  }
}

function readStored(): Stored {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Stored;
  } catch {
    return {};
  }
}
