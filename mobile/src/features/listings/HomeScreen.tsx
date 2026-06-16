import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ARButton } from '@/components/ARButton';
import { ARProductCard } from '@/components/ARProductCard';
import { useCart } from '@/store/cart.store';
import { colors, fonts, fontSizes, spacing } from '@/theme';
import type { RootStackParamList } from '@/navigation/types';
import { useSearch } from './api';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function HomeScreen() {
  const { t } = useTranslation();
  const navigation = useNavigation<Nav>();
  const cartCount = useCart((s) => s.count());
  const { data, isLoading, isError, refetch, isRefetching } = useSearch();

  if (isLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  if (isError) {
    return (
      <View style={styles.center}>
        <Text style={styles.empty}>{t('home.empty')}</Text>
        <ARButton label={t('common.retry')} variant="ghost" onPress={() => refetch()} />
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <FlatList
        data={data?.items ?? []}
        keyExtractor={(it) => it.id}
        numColumns={2}
        columnWrapperStyle={styles.row}
        contentContainerStyle={styles.list}
        onRefresh={refetch}
        refreshing={isRefetching}
        ListHeaderComponent={
          <View style={styles.header}>
            <Text style={styles.title}>{t('home.title')}</Text>
            <Pressable onPress={() => navigation.navigate('Cart')} hitSlop={8} style={styles.cartBtn}>
              <Ionicons name="cart-outline" size={26} color={colors.textPrimary} />
              {cartCount > 0 ? (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{cartCount}</Text>
                </View>
              ) : null}
            </Pressable>
          </View>
        }
        ListEmptyComponent={<Text style={styles.empty}>{t('home.empty')}</Text>}
        renderItem={({ item }) => (
          <View style={styles.cell}>
            <ARProductCard
              item={item}
              onPress={() => navigation.navigate('ListingDetail', { id: item.id })}
            />
          </View>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bgLight },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, backgroundColor: colors.bgLight },
  list: { padding: spacing.lg, gap: spacing.lg },
  row: { gap: spacing.lg },
  cell: { flex: 1 },
  title: { fontFamily: fonts.title, fontSize: fontSizes.xl, color: colors.textPrimary, marginBottom: spacing.md },
  empty: { fontFamily: fonts.body, fontSize: fontSizes.md, color: colors.textSecondary, textAlign: 'center' },
  header: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  cartBtn: { padding: spacing.xs },
  badge: {
    position: 'absolute',
    top: -2,
    right: -4,
    backgroundColor: colors.secondary,
    borderRadius: 99,
    minWidth: 18,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  badgeText: { color: colors.white, fontFamily: fonts.bodyMedium, fontSize: 11 },
});
