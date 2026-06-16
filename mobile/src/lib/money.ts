/**
 * Formate un montant FCFA. Les montants arrivent en chaîne depuis l'API
 * (BigInt sérialisé) — on évite la perte de précision.
 */
export function formatFCFA(value: string | number): string {
  const n = typeof value === 'string' ? Number(value) : value;
  if (!Number.isFinite(n)) return `${value} FCFA`;
  return `${n.toLocaleString('fr-FR').replace(/\u202f/g, ' ')} FCFA`;
}
