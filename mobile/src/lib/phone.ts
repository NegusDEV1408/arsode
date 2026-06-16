/**
 * Normalise un numéro sénégalais vers le format E.164 attendu par l'API
 * (+221 suivi de 9 chiffres), en tolérant les espaces, points, tirets et les
 * saisies locales courantes. Le placeholder affiche des espaces : on les retire.
 */
export function normalizeSenegalPhone(raw: string): string {
  let s = raw.replace(/[\s.\-()]/g, '').trim();
  if (s.startsWith('00221')) s = '+' + s.slice(2);
  if (s.startsWith('221')) s = '+' + s;
  if (/^\d{9}$/.test(s)) s = '+221' + s; // saisie locale "77XXXXXXX"
  return s;
}
