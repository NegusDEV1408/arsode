import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, fonts, fontSizes, spacing } from '@/theme';

export function Placeholder({
  titleKey,
  icon,
}: {
  titleKey: string;
  icon: keyof typeof Ionicons.glyphMap;
}) {
  const { t } = useTranslation();
  return (
    <SafeAreaView style={styles.container}>
      <Ionicons name={icon} size={48} color={colors.primary} />
      <Text style={styles.title}>{t(titleKey)}</Text>
      <Text style={styles.subtitle}>Écran à venir</Text>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.sm, backgroundColor: colors.bgLight },
  title: { fontFamily: fonts.title, fontSize: fontSizes.xl, color: colors.textPrimary },
  subtitle: { fontFamily: fonts.body, fontSize: fontSizes.sm, color: colors.textSecondary },
});
