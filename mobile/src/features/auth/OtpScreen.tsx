import { useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRoute } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { ARButton } from '@/components/ARButton';
import { ARInput } from '@/components/ARInput';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/store/auth.store';
import { colors, fonts, fontSizes, spacing } from '@/theme';
import type { AuthStackParamList } from '@/navigation/types';

export function OtpScreen() {
  const { t } = useTranslation();
  const route = useRoute<RouteProp<AuthStackParamList, 'Otp'>>();
  const verifyOtp = useAuth((s) => s.verifyOtp);
  const requestOtp = useAuth((s) => s.requestOtp);

  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onVerify() {
    setError(null);
    setLoading(true);
    try {
      // Sur succès, le store bascule la session en « authenticated » → navigation auto.
      await verifyOtp(route.params.phone, code.trim());
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Code invalide');
    } finally {
      setLoading(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <Text style={styles.title}>{t('auth.otpTitle')}</Text>
      <Text style={styles.subtitle}>{t('auth.otpSubtitle')}</Text>
      <Text style={styles.phone}>{route.params.phone}</Text>

      <ARInput
        label={t('auth.otpCode')}
        value={code}
        onChangeText={setCode}
        keyboardType="number-pad"
        maxLength={6}
        error={error ?? undefined}
        style={styles.codeInput}
      />

      <ARButton label={t('auth.verify')} onPress={onVerify} loading={loading} style={{ marginTop: spacing.md }} />

      <Pressable onPress={() => requestOtp(route.params.phone)} style={styles.link}>
        <Text style={styles.linkText}>{t('auth.resend')}</Text>
      </Pressable>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bgLight, padding: spacing.xl, gap: spacing.sm },
  title: { fontFamily: fonts.titleBold, fontSize: fontSizes.xxl, color: colors.textPrimary, marginTop: spacing.xxl },
  subtitle: { fontFamily: fonts.body, fontSize: fontSizes.md, color: colors.textSecondary },
  phone: { fontFamily: fonts.bodyMedium, fontSize: fontSizes.md, color: colors.primary, marginBottom: spacing.lg },
  codeInput: { fontFamily: fonts.price, fontSize: fontSizes.xl, letterSpacing: 8, textAlign: 'center' },
  link: { alignItems: 'center', marginTop: spacing.lg },
  linkText: { fontFamily: fonts.bodyMedium, fontSize: fontSizes.sm, color: colors.primary },
});
