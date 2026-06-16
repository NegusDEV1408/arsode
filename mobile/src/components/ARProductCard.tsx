import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ARPriceTag } from './ARPriceTag';
import { ARBadge } from './ARBadge';
import { colors, fonts, fontSizes, radii, shadow, spacing } from '@/theme';

export interface ProductCardData {
  id: string;
  title: string;
  price: string;
  imageUrl: string | null;
  city?: string | null;
  distanceKm?: number | null;
  isBoosted?: boolean;
  rating?: number | null;
  reviewCount?: number | null;
  oldPrice?: string | number | null;
  discountPct?: number | null;
  favorite?: boolean;
  seller: { displayName: string | null; verified: boolean };
}

export function ARProductCard({
  item,
  onPress,
  onToggleFavorite,
}: {
  item: ProductCardData;
  onPress?: () => void;
  onToggleFavorite?: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.card, pressed && { opacity: 0.95 }]}>
      <View style={styles.imageWrap}>
        {item.imageUrl ? (
          <Image source={{ uri: item.imageUrl }} style={styles.image} resizeMode="cover" />
        ) : (
          <View style={[styles.image, styles.placeholder]}>
            <Ionicons name="image-outline" size={28} color={colors.textSecondary} />
          </View>
        )}

        {item.discountPct ? (
          <View style={styles.discount}>
            <Text style={styles.discountText}>-{item.discountPct}%</Text>
          </View>
        ) : item.isBoosted ? (
          <View style={styles.topLeft}>
            <ARBadge variant="premium" label="Sponsorisé" />
          </View>
        ) : null}

        <Pressable onPress={onToggleFavorite} hitSlop={8} style={styles.heart}>
          <Ionicons
            name={item.favorite ? 'heart' : 'heart-outline'}
            size={18}
            color={item.favorite ? colors.danger : colors.textPrimary}
          />
        </Pressable>
      </View>

      <View style={styles.body}>
        <Text numberOfLines={2} style={styles.title}>
          {item.title}
        </Text>
        <ARPriceTag value={item.price} oldValue={item.oldPrice ?? null} size={fontSizes.md} tone="primary" />

        {item.rating != null ? (
          <View style={styles.ratingRow}>
            <Ionicons name="star" size={12} color={colors.premium} />
            <Text style={styles.rating}>
              {item.rating}
              {item.reviewCount != null ? ` (${item.reviewCount})` : ''}
            </Text>
          </View>
        ) : null}

        <View style={styles.metaRow}>
          <Text numberOfLines={1} style={styles.meta}>
            {item.seller.displayName ?? '—'}
          </Text>
          {item.seller.verified ? (
            <Ionicons name="checkmark-circle" size={14} color={colors.trust} />
          ) : null}
        </View>

        {item.distanceKm != null ? (
          <Text style={styles.distance}>
            <Ionicons name="location-outline" size={11} color={colors.textSecondary} />{' '}
            {item.distanceKm} km{item.city ? ` · ${item.city}` : ''}
          </Text>
        ) : item.city ? (
          <Text style={styles.distance}>{item.city}</Text>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radii.card,
    overflow: 'hidden',
    ...shadow.card,
  },
  imageWrap: { aspectRatio: 1, backgroundColor: colors.bgLight },
  image: { width: '100%', height: '100%' },
  placeholder: { alignItems: 'center', justifyContent: 'center' },
  topLeft: { position: 'absolute', top: spacing.sm, left: spacing.sm },
  discount: {
    position: 'absolute',
    top: spacing.sm,
    left: spacing.sm,
    backgroundColor: colors.danger,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radii.chip,
  },
  discountText: { color: colors.white, fontFamily: fonts.bodyMedium, fontSize: fontSizes.xs },
  heart: {
    position: 'absolute',
    top: spacing.sm,
    right: spacing.sm,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { padding: spacing.md, gap: 3 },
  title: { fontFamily: fonts.body, fontSize: fontSizes.sm, color: colors.textPrimary },
  ratingRow: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  rating: { fontFamily: fonts.bodyMedium, fontSize: fontSizes.xs, color: colors.textSecondary },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  meta: { fontFamily: fonts.bodyMedium, fontSize: fontSizes.xs, color: colors.textSecondary, flexShrink: 1 },
  distance: { fontFamily: fonts.body, fontSize: fontSizes.xs, color: colors.textSecondary },
});
