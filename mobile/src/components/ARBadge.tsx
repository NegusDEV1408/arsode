import { ComponentProps } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, fonts, fontSizes, radii, spacing, withAlpha } from '@/theme';

type IconName = ComponentProps<typeof Ionicons>['name'];
type BadgeVariant = 'verified' | 'premium' | 'topSeller' | 'promo' | 'new';

/** Presets fidèles à la charte : couleur + fond teinté + icône + libellé par défaut. */
const PRESETS: Record<BadgeVariant, { color: string; icon: IconName; label: string }> = {
  verified: { color: colors.primary, icon: 'checkmark-circle', label: 'Vérifié' },
  premium: { color: colors.premium, icon: 'star', label: 'Premium' },
  topSeller: { color: colors.trust, icon: 'ribbon', label: 'Top vendeur' },
  promo: { color: colors.secondary, icon: 'pricetag', label: 'Promo' },
  new: { color: colors.textSecondary, icon: 'sparkles', label: 'Nouveau' },
};

interface BadgeProps {
  /** Variante prédéfinie de la charte (Vérifié, Premium, etc.). */
  variant?: BadgeVariant;
  /** Libellé personnalisé (sinon celui du preset). */
  label?: string;
  /** Couleur ad hoc si pas de variante. */
  color?: string;
  /** Icône ad hoc si pas de variante. */
  icon?: IconName;
}

export function ARBadge({ variant, label, color, icon }: BadgeProps) {
  const preset = variant ? PRESETS[variant] : undefined;
  const tint = color ?? preset?.color ?? colors.primary;
  const text = label ?? preset?.label ?? '';
  const ic = icon ?? preset?.icon;

  return (
    <View style={[styles.badge, { backgroundColor: withAlpha(tint, 0.14) }]}>
      {ic ? <Ionicons name={ic} size={12} color={tint} /> : null}
      <Text style={[styles.badgeLabel, { color: tint }]}>{text}</Text>
    </View>
  );
}

export function ARChip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={[styles.chip, selected ? styles.chipOn : styles.chipOff]}>
      <Text style={[styles.chipLabel, { color: selected ? colors.white : colors.textPrimary }]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radii.chip,
    alignSelf: 'flex-start',
  },
  badgeLabel: { fontFamily: fonts.bodyMedium, fontSize: fontSizes.xs },
  chip: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radii.chip,
    borderWidth: 1,
  },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipOff: { backgroundColor: colors.surface, borderColor: colors.border },
  chipLabel: { fontFamily: fonts.bodyMedium, fontSize: fontSizes.sm },
});
