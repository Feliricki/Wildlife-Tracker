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
