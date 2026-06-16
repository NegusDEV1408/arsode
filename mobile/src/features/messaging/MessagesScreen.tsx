import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { FlatList, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, fonts, fontSizes, radii, spacing } from '@/theme';
import type { RootStackParamList } from '@/navigation/types';
import { useConversations } from './api';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function MessagesScreen() {
  const { t } = useTranslation();
  const navigation = useNavigation<Nav>();
  const { data, refetch, isRefetching } = useConversations();

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <Text style={styles.header}>{t('messages.title')}</Text>
      <FlatList
        data={data ?? []}
        keyExtractor={(c) => c.id}
        onRefresh={refetch}
        refreshing={isRefetching}
        contentContainerStyle={styles.list}
        ListEmptyComponent={<Text style={styles.empty}>{t('messages.empty')}</Text>}
        ItemSeparatorComponent={() => <View style={styles.sep} />}
        renderItem={({ item }) => (
          <Pressable
            style={styles.row}
            onPress={() =>
              navigation.navigate('Conversation', {
                conversationId: item.id,
                title: item.otherParty.displayName ?? item.listing?.title ?? 'Discussion',
              })
            }
          >
            {item.otherParty.avatarUrl ? (
              <Image source={{ uri: item.otherParty.avatarUrl }} style={styles.avatar} />
            ) : (
              <View style={[styles.avatar, styles.avatarPlaceholder]}>
                <Ionicons name="person" size={20} color={colors.textSecondary} />
              </View>
            )}
            <View style={styles.body}>
              <Text numberOfLines={1} style={styles.name}>
                {item.otherParty.displayName ?? '—'}
              </Text>
              <Text numberOfLines={1} style={styles.preview}>
                {item.lastMessage?.fromMe ? 'Vous : ' : ''}
                {item.lastMessage?.preview ?? item.listing?.title ?? ''}
              </Text>
            </View>
          </Pressable>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bgLight },
  header: { fontFamily: fonts.title, fontSize: fontSizes.xl, color: colors.textPrimary, padding: spacing.lg },
  list: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl },
  empty: { fontFamily: fonts.body, fontSize: fontSizes.md, color: colors.textSecondary, textAlign: 'center', marginTop: spacing.xxl },
  sep: { height: 1, backgroundColor: colors.border },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md },
  avatar: { width: 48, height: 48, borderRadius: radii.chip, backgroundColor: colors.surface },
  avatarPlaceholder: { alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, gap: 2 },
  name: { fontFamily: fonts.bodyMedium, fontSize: fontSizes.md, color: colors.textPrimary },
  preview: { fontFamily: fonts.body, fontSize: fontSizes.sm, color: colors.textSecondary },
});
