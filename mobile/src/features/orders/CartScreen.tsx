import { useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import * as WebBrowser from 'expo-web-browser';
import { useTranslation } from 'react-i18next';
import { ARButton } from '@/components/ARButton';
import { ARChip } from '@/components/ARBadge';
import { ARInput } from '@/components/ARInput';
import { ARPriceTag } from '@/components/ARPriceTag';
import { formatFCFA } from '@/lib/money';
import { ApiError } from '@/lib/api';
import { useCart } from '@/store/cart.store';
import { colors, fonts, fontSizes, radii, spacing } from '@/theme';
import { useAddresses, useCreateAddress, Address } from '@/features/addresses/api';
import { useCheckout, type DeliveryMethod, type PaymentMethod } from './api';

const DELIVERY: DeliveryMethod[] = ['pickup_in_person', 'arsode_delivery', 'seller_delivery', 'pickup_point'];
const PAYMENT: PaymentMethod[] = ['wallet', 'orange_money', 'wave', 'free_money', 'cash_on_delivery'];
const NEEDS_ADDRESS: DeliveryMethod[] = ['arsode_delivery', 'seller_delivery'];

export function CartScreen() {
  const { t } = useTranslation();
  const navigation = useNavigation();
  const items = useCart((s) => s.items);
  const setQuantity = useCart((s) => s.setQuantity);
  const clear = useCart((s) => s.clear);
  const subtotal = useCart((s) => s.subtotal());
  const checkout = useCheckout();

  const [delivery, setDelivery] = useState<DeliveryMethod>('pickup_in_person');
  const [payment, setPayment] = useState<PaymentMethod>('wallet');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const needsAddress = NEEDS_ADDRESS.includes(delivery);
  const { data: addresses } = useAddresses();
  const createAddress = useCreateAddress();
  const [selectedAddressId, setSelectedAddressId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [recipient, setRecipient] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');

  // Adresse par défaut présélectionnée.
  const effectiveAddressId = useMemo(() => {
    if (selectedAddressId) return selectedAddressId;
    return addresses?.find((a: Address) => a.isDefault)?.id ?? addresses?.[0]?.id ?? null;
  }, [selectedAddressId, addresses]);

  async function onAddAddress() {
    if (!recipient.trim() || !phone.trim() || !city.trim()) return;
    const created = await createAddress.mutateAsync({
      recipient: recipient.trim(),
      phone: phone.trim(),
      city: city.trim(),
      isDefault: !(addresses && addresses.length),
    });
    setSelectedAddressId(created.id);
    setShowForm(false);
    setRecipient('');
    setPhone('');
    setCity('');
  }

  async function onCheckout() {
    setError(null);
    if (needsAddress && !effectiveAddressId) {
      return setError(t('cart.needAddress'));
    }
    try {
      const res = await checkout.mutateAsync({
        items: items.map((i) => ({ listingId: i.listingId, quantity: i.quantity })),
        deliveryMethod: delivery,
        paymentMethod: payment,
        addressId: needsAddress ? effectiveAddressId ?? undefined : undefined,
      });
      if (res.payment.paymentUrl) await WebBrowser.openBrowserAsync(res.payment.paymentUrl);
      clear();
      setSuccess(true);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Erreur');
    }
  }

  if (success || items.length === 0) {
    return (
      <SafeAreaView style={styles.empty}>
        <Ionicons name={success ? 'checkmark-circle' : 'cart-outline'} size={56} color={success ? colors.primary : colors.textSecondary} />
        <Text style={styles.emptyText}>{success ? t('cart.success') : t('cart.empty')}</Text>
        {success ? <ARButton label={t('common.back')} variant="ghost" onPress={() => navigation.goBack()} /> : null}
      </SafeAreaView>
    );
  }

  return (
    <View style={styles.flex}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        {items.map((item) => (
          <View key={item.listingId} style={styles.row}>
            {item.imageUrl ? (
              <Image source={{ uri: item.imageUrl }} style={styles.thumb} />
            ) : (
              <View style={[styles.thumb, styles.placeholder]}>
                <Ionicons name="image-outline" size={20} color={colors.textSecondary} />
              </View>
            )}
            <View style={styles.rowBody}>
              <Text numberOfLines={1} style={styles.itemTitle}>{item.title}</Text>
              <ARPriceTag value={item.price} size={fontSizes.sm} />
            </View>
            <View style={styles.qty}>
              <Pressable onPress={() => setQuantity(item.listingId, item.quantity - 1)} hitSlop={8}>
                <Ionicons name="remove-circle-outline" size={26} color={colors.textSecondary} />
              </Pressable>
              <Text style={styles.qtyValue}>{item.quantity}</Text>
              <Pressable onPress={() => setQuantity(item.listingId, item.quantity + 1)} hitSlop={8}>
                <Ionicons name="add-circle" size={26} color={colors.primary} />
              </Pressable>
            </View>
          </View>
        ))}

        <Text style={styles.section}>{t('cart.deliveryMethod')}</Text>
        <View style={styles.chips}>
          {DELIVERY.map((d) => (
            <ARChip key={d} label={t(`cart.${d}`)} selected={delivery === d} onPress={() => setDelivery(d)} />
          ))}
        </View>

        {needsAddress ? (
          <>
            <Text style={styles.section}>{t('cart.address')}</Text>
            {addresses && addresses.length > 0 ? (
              <View style={styles.chips}>
                {addresses.map((a: Address) => (
                  <ARChip
                    key={a.id}
                    label={`${a.label} · ${a.city}`}
                    selected={effectiveAddressId === a.id}
                    onPress={() => setSelectedAddressId(a.id)}
                  />
                ))}
              </View>
            ) : (
              <Text style={styles.hint}>{t('cart.selectAddress')}</Text>
            )}

            {showForm ? (
              <View style={styles.form}>
                <ARInput label={t('cart.recipient')} value={recipient} onChangeText={setRecipient} />
                <ARInput label={t('cart.phone')} value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
                <ARInput label={t('cart.addressCity')} value={city} onChangeText={setCity} />
                <ARButton label={t('cart.save')} onPress={onAddAddress} loading={createAddress.isPending} />
              </View>
            ) : (
              <Pressable onPress={() => setShowForm(true)} style={styles.addLink}>
                <Ionicons name="add" size={18} color={colors.primary} />
                <Text style={styles.addLinkText}>{t('cart.addAddress')}</Text>
              </Pressable>
            )}
          </>
        ) : null}

        <Text style={styles.section}>{t('cart.payment')}</Text>
        <View style={styles.chips}>
          {PAYMENT.map((p) => (
            <ARChip key={p} label={t(`cart.${p}`)} selected={payment === p} onPress={() => setPayment(p)} />
          ))}
        </View>

        {error ? <Text style={styles.error}>{error}</Text> : null}
      </ScrollView>

      <View style={styles.footer}>
        <View style={styles.totalRow}>
          <Text style={styles.totalLabel}>{t('cart.subtotal')}</Text>
          <Text style={styles.totalValue}>{formatFCFA(subtotal)}</Text>
        </View>
        <ARButton label={t('cart.checkout')} onPress={onCheckout} loading={checkout.isPending} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.bgLight },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, backgroundColor: colors.bgLight },
  emptyText: { fontFamily: fonts.title, fontSize: fontSizes.lg, color: colors.textPrimary },
  container: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxl },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radii.card,
    padding: spacing.md,
  },
  thumb: { width: 56, height: 56, borderRadius: radii.button, backgroundColor: colors.bgLight },
  placeholder: { alignItems: 'center', justifyContent: 'center' },
  rowBody: { flex: 1, gap: 2 },
  itemTitle: { fontFamily: fonts.bodyMedium, fontSize: fontSizes.sm, color: colors.textPrimary },
  qty: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  qtyValue: { fontFamily: fonts.price, fontSize: fontSizes.md, color: colors.textPrimary, minWidth: 20, textAlign: 'center' },
  section: { fontFamily: fonts.bodyMedium, fontSize: fontSizes.sm, color: colors.textSecondary, marginTop: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  hint: { fontFamily: fonts.body, fontSize: fontSizes.sm, color: colors.textSecondary },
  form: { gap: spacing.sm, backgroundColor: colors.surface, borderRadius: radii.card, padding: spacing.md },
  addLink: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  addLinkText: { fontFamily: fonts.bodyMedium, fontSize: fontSizes.sm, color: colors.primary },
  error: { fontFamily: fonts.body, fontSize: fontSizes.sm, color: colors.danger },
  footer: { padding: spacing.lg, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.surface, gap: spacing.md },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  totalLabel: { fontFamily: fonts.body, fontSize: fontSizes.md, color: colors.textSecondary },
  totalValue: { fontFamily: fonts.price, fontSize: fontSizes.lg, color: colors.textPrimary },
});
