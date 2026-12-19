import { DOCUMENT } from '@angular/common';
import { Injectable, computed, effect, inject, signal } from '@angular/core';

/** What the user picked. "system" follows the operating system. */
export type ThemePreference = 'dark' | 'light' | 'system';
/** What is actually on screen. */
export type ResolvedTheme = 'dark' | 'light';

export const THEME_STORAGE_KEY = 'wt.theme';

const PREFERENCES: readonly ThemePreference[] = ['dark', 'light', 'system'];

/**
 * The colour theme: dark unless the user picks otherwise, remembered in localStorage.
 *
 * The class on <html> is also set by a small script in index.html before Angular starts,
 * so the page never flashes the wrong theme. This service keeps it in step afterwards.
 */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly document = inject(DOCUMENT);
  private readonly systemQuery = this.document.defaultView?.matchMedia('(prefers-color-scheme: dark)');

  private readonly _preference = signal<ThemePreference>(readPreference());
  private readonly systemDark = signal(this.systemQuery?.matches ?? true);

  readonly preference = this._preference.asReadonly();
  readonly resolved = computed<ResolvedTheme>(() => {
    const preference = this._preference();
    if (preference === 'system') return this.systemDark() ? 'dark' : 'light';
    return preference;
  });

  constructor() {
    this.systemQuery?.addEventListener('change', event => this.systemDark.set(event.matches));

    effect(() => {
      const theme = this.resolved();
      const root = this.document.documentElement;
      root.classList.toggle('dark', theme === 'dark');
      root.style.colorScheme = theme;
      this.document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute('content', theme === 'dark' ? '#0d1214' : '#ffffff');
    });
  }

  set(preference: ThemePreference): void {
    this._preference.set(preference);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, preference);
    } catch {
      // Storage can be blocked (private mode). The choice then lasts until the page closes.
    }
  }
}

function readPreference(): ThemePreference {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    if (PREFERENCES.includes(stored as ThemePreference)) return stored as ThemePreference;
  } catch {
    // Fall through to the default.
  }
  return 'dark';
}
