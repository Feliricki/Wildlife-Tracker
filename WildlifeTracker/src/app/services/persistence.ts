/**
 * Small helpers for the settings kept in localStorage. Storage can be missing, full or hold something old or
 * edited by hand, so reading never throws and always returns an object; callers check each field they use.
 */
export function readStored<T extends object>(key: string): Partial<T> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
    return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Partial<T>) : {};
  } catch {
    return {};
  }
}

export function writeStored(key: string, value: object): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Not saved; the setting just won't survive a reload.
  }
}
