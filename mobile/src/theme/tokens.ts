/**
 * Design tokens ARSODE — dérivés de la charte graphique du cahier des charges.
 */
export const colors = {
  primary: '#00A86B', // Vert Afrique
  secondary: '#FF6B35', // Orange soleil
  trust: '#1A56DB', // Bleu confiance
  premium: '#F4B942', // Or premium
  danger: '#EF4444',
  textPrimary: '#0F172A',
  textSecondary: '#64748B',
  bgLight: '#F8FAFC',
  bgDark: '#0F172A',
  surface: '#FFFFFF',
  border: '#E2E8F0',
  white: '#FFFFFF',
} as const;

export const radii = {
  card: 16,
  button: 12,
  chip: 99,
  input: 12,
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

/** Noms de familles correspondant aux polices chargées via @expo-google-fonts. */
export const fonts = {
  title: 'PlusJakartaSans_700Bold',
  titleBold: 'PlusJakartaSans_800ExtraBold',
  body: 'DMSans_400Regular',
  bodyMedium: 'DMSans_500Medium',
  price: 'Sora_700Bold',
} as const;

export const fontSizes = {
  xs: 12,
  sm: 14,
  md: 16,
  lg: 18,
  xl: 22,
  xxl: 28,
} as const;

export const shadow = {
  card: {
    shadowColor: '#00A86B',
    shadowOpacity: 0.12,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
} as const;

/**
 * Renvoie une couleur hex (#RRGGBB) en rgba avec l'alpha donné.
 * Sert aux fonds teintés clairs des badges (ex. Premium sur fond or pâle).
 */
export function withAlpha(hex: string, alpha: number): string {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export const theme = { colors, radii, spacing, fonts, fontSizes, shadow };
export type Theme = typeof theme;
