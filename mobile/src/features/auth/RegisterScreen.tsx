import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { ARButton } from '@/components/ARButton';
import { ARChip } from '@/components/ARBadge';
import { ARInput } from '@/components/ARInput';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/store/auth.store';
import { colors, fonts, fontSizes, spacing } from '@/theme';
import type { AuthStackParamList } from '@/navigation/types';

type Nav = NativeStackNavigationProp<AuthStackParamList, 'Register'>;

export function RegisterScreen() {
  const { t } = useTranslation();
  const navigation = useNavigation<Nav>();
  const register = useAuth((s) => s.register);
  const requestOtp = useAuth((s) => s.requestOtp);

  const [displayName, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [accountType, setAccountType] = useState<'buyer' | 'individual_seller'>('buyer');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit() {
    setError(null);
    setLoading(true);
    try {
      const trimmedPhone = phone.trim();
      await register({
        displayName: displayName.trim(),
        phone: trimmedPhone,
        email: email.trim() || undefined,
        password,
        accountType,
      });
      await requestOtp(trimmedPhone);
      navigation.navigate('Otp', { phone: trimmedPhone });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Erreur');
    } finally {
      setLoading(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          <Text style={styles.title}>{t('auth.registerTitle')}</Text>

          <ARInput label={t('auth.name')} value={displayName} onChangeText={setName} autoCapitalize="words" />
          <ARInput
            label={t('auth.phone')}
            value={phone}
            onChangeText={setPhone}
            placeholder={t('auth.phonePlaceholder')}
            keyboardType="phone-pad"
            autoCapitalize="none"
          />
          <ARInput label={t('auth.email')} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" />
          <ARInput label={t('auth.password')} value={password} onChangeText={setPassword} secureTextEntry error={error ?? undefined} />

          <Text style={styles.section}>{t('auth.iAm')}</Text>
          <View style={styles.chips}>
            <ARChip label={t('auth.asBuyer')} selected={accountType === 'buyer'} onPress={() => setAccountType('buyer')} />
            <ARChip label={t('auth.asSeller')} selected={accountType === 'individual_seller'} onPress={() => setAccountType('individual_seller')} />
          </View>

          <ARButton label={t('auth.createAccount')} onPress={onSubmit} loading={loading} style={{ marginTop: spacing.lg }} />

          <Pressable onPress={() => navigation.navigate('Login')} style={styles.link}>
            <Text style={styles.linkText}>{t('auth.haveAccount')}</Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bgLight },
  flex: { flex: 1 },
  container: { padding: spacing.xl, gap: spacing.md },
  title: { fontFamily: fonts.titleBold, fontSize: fontSizes.xxl, color: colors.textPrimary, marginBottom: spacing.sm },
  section: { fontFamily: fonts.bodyMedium, fontSize: fontSizes.sm, color: colors.textSecondary, marginTop: spacing.sm },
  chips: { flexDirection: 'row', gap: spacing.sm },
  link: { alignItems: 'center', marginTop: spacing.lg },
  linkText: { fontFamily: fonts.bodyMedium, fontSize: fontSizes.sm, color: colors.primary },
});
