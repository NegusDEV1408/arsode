import { Ionicons } from '@expo/vector-icons';
import type { RouteProp } from '@react-navigation/native';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ARBadge } from '@/components/ARBadge';
import { ARButton } from '@/components/ARButton';
import { ARPriceTag } from '@/components/ARPriceTag';
import { useCart } from '@/store/cart.store';
import { useCreateConversation } from '@/features/messaging/api';
import { colors, fonts, fontSizes, spacing } from '@/theme';
import type { RootStackParamList } from '@/navigation/types';
import { useListing } from './api';

const CONDITION_LABEL: Record<string, string> = {
  new: 'Neuf',
  like_new: 'Comme neuf',
  good: 'Bon état',
  acceptable: 'Correct',
};

type Nav = NativeStackNavigationProp<RootStackParamList, 'ListingDetail'>;

export function ListingDetailScreen() {
  const { t } = useTranslation();
  const navigation = useNavigation<Nav>();
  const route = useRoute<RouteProp<RootStackParamList, 'ListingDetail'>>();
  const { data, isLoading } = useListing(route.params.id);
  const addToCart = useCart((s) => s.add);
  const createConversation = useCreateConversation();

  if (isLoading || !data) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  const cover = data.images[0]?.url;
  return (
    <View style={styles.flex}>
      <ScrollView contentContainerStyle={styles.scroll}>
        {cover ? (
          <Image source={{ uri: cover }} style={styles.cover} resizeMode="cover" />
        ) : (
          <View style={[styles.cover, styles.placeholder]}>
            <Ionicons name="image-outline" size={40} color={colors.textSecondary} />
          </View>
        )}

        <View style={styles.body}>
          <ARPriceTag value={data.price} size={fontSizes.xxl} tone="primary" />
          <Text style={styles.title}>{data.title}</Text>
          <View style={styles.metaRow}>
            <ARBadge label={CONDITION_LABEL[data.condition] ?? data.condition} color={colors.trust} />
            {data.city ? <Text style={styles.city}>{data.city}</Text> : null}
          </View>

          <View style={styles.sellerRow}>
            <Ionicons name="storefront-outline" size={18} color={colors.textSecondary} />
            <Text style={styles.seller}>
              {t('listing.soldBy')} {data.seller.displayName ?? '—'}
            </Text>
            {data.seller.verified ? <Ionicons name="checkmark-circle" size={16} color={colors.trust} /> : null}
          </View>

          {data.description ? <Text style={styles.description}>{data.description}</Text> : null}
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <ARButton
          label={t('listing.contact')}
          variant="ghost"
          icon="chatbubble-outline"
          style={styles.footerBtn}
          loading={createConversation.isPending}
          onPress={async () => {
            const conv = await createConversation
              .mutateAsync({ listingId: data.id, sellerId: data.seller.id })
              .catch(() => null);
            if (conv) {
              navigation.navigate('Conversation', {
                conversationId: conv.id,
                title: data.seller.displayName ?? data.title,
              });
            }
          }}
        />
        <ARButton
          label={t('listing.addToCart')}
          icon="cart-outline"
          style={styles.footerBtn}
          onPress={() => {
            addToCart({
              listingId: data.id,
              title: data.title,
              price: data.price,
              imageUrl: data.images[0]?.url ?? null,
              sellerId: data.seller.id,
              sellerName: data.seller.displayName,
            });
            navigation.navigate('Cart');
          }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.surface },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bgLight },
  scroll: { paddingBottom: spacing.xxl },
  cover: { width: '100%', aspectRatio: 1, backgroundColor: colors.bgLight },
  placeholder: { alignItems: 'center', justifyContent: 'center' },
  body: { padding: spacing.xl, gap: spacing.sm },
  title: { fontFamily: fonts.title, fontSize: fontSizes.xl, color: colors.textPrimary },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  city: { fontFamily: fonts.body, fontSize: fontSizes.sm, color: colors.textSecondary },
  sellerRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.sm },
  seller: { fontFamily: fonts.bodyMedium, fontSize: fontSizes.sm, color: colors.textPrimary },
  description: { fontFamily: fonts.body, fontSize: fontSizes.md, color: colors.textPrimary, lineHeight: 24, marginTop: spacing.md },
  footer: {
    flexDirection: 'row',
    gap: spacing.md,
    padding: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  footerBtn: { flex: 1 },
});
