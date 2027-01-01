/**
 * « Articles à montrer », choisis avant le live : gardés sur l'appareil du
 * diffuseur, qui les présente d'un toucher depuis le catalogue. Le serveur ne
 * retient que le premier (le produit du live).
 */
const lists = new Map<string, string[]>();

export function setShowcase(liveId: string, productIds: string[]) {
  if (productIds.length) lists.set(liveId, productIds);
}

/** Les lignes du catalogue qui ont été choisies, dans l'ordre du choix. */
export function showcaseRows<T extends { id: string }>(liveId: string, rows: T[]): T[] {
  return (lists.get(liveId) ?? []).flatMap((id) => rows.find((row) => row.id === id) ?? []);
}
