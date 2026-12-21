/** The new set of hidden animals after the user clicks one in the legend. */
export function toggled(hidden: ReadonlySet<string>, individual: string): Set<string> {
  const next = new Set(hidden);
  if (!next.delete(individual)) next.add(individual);
  return next;
}

/**
 * Hides everyone except one animal. Doing it again to the animal that is already alone brings everyone back,
 * so the same button works as a toggle.
 */
export function isolated(all: Iterable<string>, hidden: ReadonlySet<string>, individual: string): Set<string> {
  const others = [...all].filter(id => id !== individual);
  const alreadyAlone = others.every(id => hidden.has(id)) && !hidden.has(individual);
  return alreadyAlone ? new Set() : new Set(others);
}

/** Hides every animal. */
export function allHidden(all: Iterable<string>): Set<string> {
  return new Set(all);
}

/** True when nobody in the list is shown. */
export function everyoneHidden(all: Iterable<string>, hidden: ReadonlySet<string>): boolean {
  for (const id of all) if (!hidden.has(id)) return false;
  return true;
}

/** Hides a group of animals, or shows them all again if they were all hidden already. */
export function groupToggled(hidden: ReadonlySet<string>, group: readonly string[]): Set<string> {
  const next = new Set(hidden);
  if (everyoneHidden(group, hidden)) for (const id of group) next.delete(id);
  else for (const id of group) next.add(id);
  return next;
}
