import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { ARButton } from '@/components/ARButton';
import { ARChip } from '@/components/ARBadge';
import { ARInput } from '@/components/ARInput';
import { ApiError } from '@/lib/api';
import { colors, fonts, fontSizes, spacing } from '@/theme';
import { useCategories, useCreateListing, CategoryNode } from './api';

type Condition = 'new' | 'like_new' | 'good' | 'acceptable';
const CONDITIONS: Condition[] = ['new', 'like_new', 'good', 'acceptable'];
const CONDITION_KEY: Record<Condition, string> = {
  new: 'publish.conditionNew',
  like_new: 'publish.conditionLikeNew',
  good: 'publish.conditionGood',
  acceptable: 'publish.conditionAcceptable',
};

export function PublishScreen() {
  const { t } = useTranslation();
  const { data: categories } = useCategories();
  const createListing = useCreateListing();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [city, setCity] = useState('');
  const [condition, setCondition] = useState<Condition>('good');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [imageUrl, setImageUrl] = useState('');
  const [allowsDelivery, setAllowsDelivery] = useState(true);
  const [allowsPickup, setAllowsPickup] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  // Catégories feuilles (sous-catégories) pour le choix.
  const leaves = (categories ?? []).flatMap((c: CategoryNode) => c.children ?? []);

  async function onSubmit() {
    setError(null);
    setDone(false);
    if (!title.trim()) return setError(t('publish.missingTitle'));
    if (!categoryId) return setError(t('publish.missingCategory'));
    try {
      await createListing.mutateAsync({
        title: title.trim(),
        description: description.trim() || undefined,
        categoryId,
        price: Number(price) || 0,
        condition,
        city: city.trim() || undefined,
        allowsDelivery,
        allowsPickup,
        images: imageUrl.trim() ? [{ url: imageUrl.trim() }] : undefined,
        publish: true,
      });
      setDone(true);
      setTitle('');
      setDescription('');
      setPrice('');
      setImageUrl('');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Erreur');
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          <Text style={styles.title}>{t('publish.title')}</Text>

          <ARInput label={t('publish.name')} value={title} onChangeText={setTitle} placeholder={t('publish.namePlaceholder')} />
          <ARInput
            label={t('publish.description')}
            value={description}
            onChangeText={setDescription}
            multiline
            style={styles.textarea}
          />
          <ARInput label={t('publish.price')} value={price} onChangeText={setPrice} keyboardType="number-pad" />

          <Text style={styles.section}>{t('publish.category')}</Text>
          <View style={styles.chips}>
            {leaves.map((c: CategoryNode) => (
              <ARChip key={c.id} label={c.name} selected={categoryId === c.id} onPress={() => setCategoryId(c.id)} />
            ))}
          </View>

          <Text style={styles.section}>{t('publish.condition')}</Text>
          <View style={styles.chips}>
            {CONDITIONS.map((c) => (
              <ARChip key={c} label={t(CONDITION_KEY[c])} selected={condition === c} onPress={() => setCondition(c)} />
            ))}
          </View>

          <ARInput label={t('publish.city')} value={city} onChangeText={setCity} />
          <ARInput label={t('publish.addImage')} value={imageUrl} onChangeText={setImageUrl} autoCapitalize="none" keyboardType="url" />

          <Text style={styles.section}>{t('publish.options')}</Text>
          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>{t('publish.delivery')}</Text>
            <Switch value={allowsDelivery} onValueChange={setAllowsDelivery} trackColor={{ true: colors.primary }} />
          </View>
          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>{t('publish.pickup')}</Text>
            <Switch value={allowsPickup} onValueChange={setAllowsPickup} trackColor={{ true: colors.primary }} />
          </View>

          {error ? <Text style={styles.error}>{error}</Text> : null}
          {done ? <Text style={styles.success}>{t('publish.success')}</Text> : null}

          <ARButton
            label={t('publish.publish')}
            onPress={onSubmit}
            loading={createListing.isPending}
            style={{ marginTop: spacing.lg }}
          />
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
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  textarea: { height: 100, paddingTop: spacing.md, textAlignVertical: 'top' },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  switchLabel: { fontFamily: fonts.body, fontSize: fontSizes.md, color: colors.textPrimary },
  error: { fontFamily: fonts.body, fontSize: fontSizes.sm, color: colors.danger },
  success: { fontFamily: fonts.bodyMedium, fontSize: fontSizes.md, color: colors.primary },
});
