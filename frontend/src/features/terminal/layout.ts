/** Keeps the split groups in step with the live sessions: drops dead ids, appends new sessions as their own group. */
export function reconcileGroups(groups: readonly (readonly string[])[], ids: readonly string[]): string[][] {
  const alive = new Set(ids);
  const placed = new Set<string>();
  const next: string[][] = [];
  for (const group of groups) {
    const members = group.filter((id) => alive.has(id) && !placed.has(id));
    members.forEach((id) => placed.add(id));
    if (members.length > 0) next.push(members);
  }
  for (const id of ids) if (!placed.has(id)) next.push([id]);
  return next;
}

/** Puts `id` next to `target` in the target's group. */
export function splitGroup(groups: readonly (readonly string[])[], target: string, id: string): string[][] {
  const without = groups.map((group) => group.filter((member) => member !== id)).filter((group) => group.length > 0);
  const index = without.findIndex((group) => group.includes(target));
  if (index < 0) return [...without, [id]];
  return without.map((group, i) => {
    if (i !== index) return group;
    const at = group.indexOf(target);
    return [...group.slice(0, at + 1), id, ...group.slice(at + 1)];
  });
}

/** The session to activate after `removed` goes away: its neighbour in the flat tab order. */
export function neighbourOf(order: readonly string[], removed: string): string | null {
  const index = order.indexOf(removed);
  const rest = order.filter((id) => id !== removed);
  if (rest.length === 0) return null;
  return rest[Math.min(Math.max(index, 0), rest.length - 1)] ?? null;
}
