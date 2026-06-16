export function formatFCFA(value: string | number): string {
  const n = typeof value === 'string' ? Number(value) : value;
  if (!Number.isFinite(n)) return `${value} FCFA`;
  return `${n.toLocaleString('fr-FR').replace(/\u202f/g, ' ')} FCFA`;
}

export function formatDate(value: string): string {
  return new Date(value).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}
