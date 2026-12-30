// Shared default so containers don't each allocate a per-render empty Set.
export const EMPTY_SELECTION: ReadonlySet<string> = new Set<string>();

// Card ids are unique within one player. A foreign attachment shares its host's
// board, so use its full game key there and keep id for the wire and registry.
export function seatCardKey(card: { id: string; foreignKey?: string }): string {
  return card.foreignKey ?? card.id;
}
