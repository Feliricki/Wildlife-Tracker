/**
 * Suggestions for the study search, matched the way the server matches when the search is sent: the typed text is a literal piece
 * of the name (no wildcards, no patterns, so "%", "_", "[" and "(" are just characters), upper and lower case are the same, and
 * accents are kept, as the database does. The text is not trimmed either: "long " (with the space) only matches names with a space after "long".
 */
export interface SuggestionIndex {
  readonly names: readonly string[];
  /** The same names in lower case, in the same order. */
  readonly folded: readonly string[];
}

export interface Suggestion {
  name: string;
  /** Where the typed text sits in the name, for highlighting. */
  start: number;
  length: number;
}

/** Fewer characters than this match too much to be a suggestion. */
export const MIN_QUERY_LENGTH = 2;

const WORD_CHARACTER = /[\p{L}\p{N}]/u;

/** Sorted and without duplicates, so equal ranks come out in alphabetical order without sorting per keystroke. */
export function buildSuggestionIndex(names: Iterable<string>): SuggestionIndex {
  const unique = [...new Set([...names].map(name => name.trim()).filter(name => name.length > 0))];
  unique.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
  return { names: unique, folded: unique.map(name => name.toLowerCase()) };
}

/**
 * Names that contain the text: first those that start with it, then those with a word that starts with it ("mig" in "Long migration"),
 * then any other occurrence. One pass over the names, and it stops early once enough names start with the text.
 */
export function suggest(index: SuggestionIndex, text: string, limit = 6): Suggestion[] {
  if (text.trim().length < MIN_QUERY_LENGTH) return [];
  const needle = text.toLowerCase();
  const ranks: Suggestion[][] = [[], [], []];

  for (let i = 0; i < index.folded.length; i++) {
    const at = index.folded[i].indexOf(needle);
    if (at < 0) continue;

    const name = index.names[i];
    if (name.toLowerCase() === needle) continue; // Nothing left to complete.

    const rank = at === 0 ? 0 : startsWord(index.folded[i], at) ? 1 : 2;
    const bucket = ranks[rank];
    if (bucket.length < limit) bucket.push({ name, start: at, length: needle.length });
    if (rank === 0 && bucket.length >= limit) break;
  }
  return ranks.flat().slice(0, limit);
}

/** A match starts a word when the character before it is not a letter or a digit. */
function startsWord(folded: string, at: number): boolean {
  const before = String.fromCodePoint(folded.codePointAt(at - 1) ?? 0x20);
  return !WORD_CHARACTER.test(before);
}
