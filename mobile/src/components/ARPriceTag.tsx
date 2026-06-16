import { StyleSheet, Text, TextStyle, View } from 'react-native';
import { formatFCFA } from '@/lib/money';
import { colors, fonts, fontSizes } from '@/theme';

export function ARPriceTag({
  value,
  size = fontSizes.lg,
  tone = 'dark',
  oldValue,
  style,
}: {
  value: string | number;
  size?: number;
  /** 'dark' (#0F172A) par défaut, 'primary' = vert ARSODE (fiche produit). */
  tone?: 'dark' | 'primary';
  /** Ancien prix barré (promo). */
  oldValue?: string | number | null;
  style?: TextStyle;
}) {
  const color = tone === 'primary' ? colors.primary : colors.textPrimary;
  return (
    <View style={styles.row}>
      <Text style={[styles.price, { fontSize: size, color }, style]}>{formatFCFA(value)}</Text>
      {oldValue != null ? (
        <Text style={[styles.old, { fontSize: Math.max(11, size * 0.6) }]}>{formatFCFA(oldValue)}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'baseline', gap: 6, flexWrap: 'wrap' },
  price: { fontFamily: fonts.price },
  old: {
    fontFamily: fonts.body,
    color: colors.textSecondary,
    textDecorationLine: 'line-through',
  },
});
