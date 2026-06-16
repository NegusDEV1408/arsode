import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { ARButton } from '@/components/ARButton';
import { ARInput } from '@/components/ARInput';
import { normalizeSenegalPhone } from '@/lib/phone';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/store/auth.store';
import { colors, fonts, fontSizes, spacing } from '@/theme';
import type { AuthStackParamList } from '@/navigation/types';

type Nav = NativeStackNavigationProp<AuthStackParamList, 'Login'>;

export function LoginScreen() {
  const { t } = useTranslation();
  const navigation = useNavigation<Nav>();
  const login = useAuth((s) => s.login);
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit() {
    setError(null);
    setLoading(true);
    try {
      await login({ phone: normalizeSenegalPhone(phone) }, password);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t('auth.error'));
    } finally {
      setLoading(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.container}
      >
        <View style={styles.header}>
          <Text style={styles.logo}>ARSODE</Text>
          <Text style={styles.tagline}>{t('common.tagline')}</Text>
        </View>

        <Text style={styles.title}>{t('auth.loginTitle')}</Text>

        <ARInput
          label={t('auth.phone')}
          value={phone}
          onChangeText={setPhone}
          placeholder={t('auth.phonePlaceholder')}
          keyboardType="phone-pad"
          autoCapitalize="none"
        />
        <ARInput
          label={t('auth.password')}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          error={error ?? undefined}
        />

        <ARButton label={t('auth.login')} onPress={onSubmit} loading={loading} style={{ marginTop: spacing.md }} />

        <Pressable onPress={() => navigation.navigate('Register')} style={styles.link}>
          <Text style={styles.linkText}>{t('auth.noAccount')}</Text>
        </Pressable>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bgLight },
  container: { flex: 1, padding: spacing.xl, justifyContent: 'center', gap: spacing.md },
  header: { alignItems: 'center', marginBottom: spacing.xl },
  logo: { fontFamily: fonts.titleBold, fontSize: fontSizes.xxl, color: colors.primary, letterSpacing: 1 },
  tagline: { fontFamily: fonts.body, fontSize: fontSizes.sm, color: colors.textSecondary, marginTop: spacing.xs },
  title: { fontFamily: fonts.title, fontSize: fontSizes.xl, color: colors.textPrimary, marginBottom: spacing.sm },
  link: { alignItems: 'center', marginTop: spacing.lg },
  linkText: { fontFamily: fonts.bodyMedium, fontSize: fontSizes.sm, color: colors.primary },
});
