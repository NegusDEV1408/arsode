import { ComponentProps } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, fonts, fontSizes, radii, spacing } from '@/theme';

type Variant = 'primary' | 'secondary' | 'text' | 'danger' | 'ghost';
type IconName = ComponentProps<typeof Ionicons>['name'];

interface Props {
  label: string;
  onPress?: () => void;
  variant?: Variant;
  icon?: IconName;
  iconPosition?: 'left' | 'right';
  loading?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
}

/** Couleur du texte/icône par variante. */
const fg: Record<Variant, string> = {
  primary: colors.white,
  danger: colors.white,
  secondary: colors.primary,
  ghost: colors.primary, // alias historique de "secondary" (contour)
  text: colors.primary,
};

/** Fond par variante. */
const bg: Record<Variant, string> = {
  primary: colors.primary,
  danger: colors.danger,
  secondary: 'transparent',
  ghost: 'transparent',
  text: 'transparent',
};

const isOutlined = (v: Variant) => v === 'secondary' || v === 'ghost';

export function ARButton({
  label,
  onPress,
  variant = 'primary',
  icon,
  iconPosition = 'left',
  loading,
  disabled,
  style,
}: Props) {
  const inactive = disabled || loading;
  const color = fg[variant];
  const isText = variant === 'text';

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={inactive}
      style={({ pressed }) => [
        styles.base,
        isText && styles.textVariant,
        { backgroundColor: bg[variant], opacity: inactive ? 0.55 : pressed ? 0.9 : 1 },
        isOutlined(variant) && styles.outlined,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={color} />
      ) : (
        <View style={styles.row}>
          {icon && iconPosition === 'left' ? (
            <Ionicons name={icon} size={18} color={color} />
          ) : null}
          <Text style={[styles.label, { color }]}>{label}</Text>
          {icon && iconPosition === 'right' ? (
            <Ionicons name={icon} size={18} color={color} />
          ) : null}
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    height: 52,
    borderRadius: radii.button,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  textVariant: { height: 'auto', paddingVertical: spacing.sm, paddingHorizontal: spacing.sm },
  outlined: { borderWidth: 1.5, borderColor: colors.primary },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  label: { fontFamily: fonts.title, fontSize: fontSizes.md },
});
