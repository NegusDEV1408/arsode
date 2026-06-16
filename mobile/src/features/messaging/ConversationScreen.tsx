import { useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { RouteProp } from '@react-navigation/native';
import { useRoute } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import type { Socket } from 'socket.io-client';
import { useTranslation } from 'react-i18next';
import { formatFCFA } from '@/lib/money';
import { connectMessaging } from '@/lib/socket';
import { useAuth } from '@/store/auth.store';
import { colors, fonts, fontSizes, radii, spacing } from '@/theme';
import type { RootStackParamList } from '@/navigation/types';
import { useMakeOffer, useMessages, useRespondOffer, useSendMessage, type Message } from './api';

export function ConversationScreen() {
  const { t } = useTranslation();
  const route = useRoute<RouteProp<RootStackParamList, 'Conversation'>>();
  const conversationId = route.params.conversationId;
  const me = useAuth((s) => s.user?.id);

  const { data, refetch } = useMessages(conversationId);
  const sendMessage = useSendMessage(conversationId);
  const makeOffer = useMakeOffer(conversationId);
  const respondOffer = useRespondOffer(conversationId);

  const [appended, setAppended] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const [offerOpen, setOfferOpen] = useState(false);
  const [offerAmount, setOfferAmount] = useState('');
  const [counterFor, setCounterFor] = useState<string | null>(null);
  const socketRef = useRef<Socket | null>(null);

  // Connexion temps réel : rejoint la conversation et écoute les événements.
  useEffect(() => {
    let active = true;
    let socket: Socket | null = null;
    connectMessaging().then((s) => {
      if (!active) return s.disconnect();
      socket = s;
      socketRef.current = s;
      s.emit('conversation:join', { conversationId });
      s.on('message:new', (msg: Message) => {
        if (msg.conversationId === conversationId) setAppended((prev) => [...prev, msg]);
      });
      s.on('offer:new', () => refetch());
      s.on('offer:update', () => refetch());
    });
    return () => {
      active = false;
      if (socket) {
        socket.emit('conversation:leave', { conversationId });
        socket.disconnect();
      }
      socketRef.current = null;
    };
  }, [conversationId, refetch]);

  // Fil combiné (historique + messages reçus en direct), dédupliqué, plus récent en bas.
  const timeline = useMemo(() => {
    const map = new Map<string, Message>();
    for (const m of data?.items ?? []) map.set(m.id, m);
    for (const m of appended) map.set(m.id, m);
    return [...map.values()].sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
  }, [data, appended]);

  async function onSend() {
    const body = text.trim();
    if (!body) return;
    setText('');
    await sendMessage.mutateAsync(body).catch(() => undefined);
  }

  async function onProposeOffer() {
    const amount = Number(offerAmount);
    if (!Number.isFinite(amount) || amount <= 0) return;
    if (counterFor) {
      await respondOffer.mutateAsync({ offerId: counterFor, action: 'counter', counterAmount: amount }).catch(() => undefined);
    } else {
      await makeOffer.mutateAsync(amount).catch(() => undefined);
    }
    setOfferAmount('');
    setOfferOpen(false);
    setCounterFor(null);
  }

  function renderItem({ item }: { item: Message }) {
    const mine = item.senderId === me;
    if (item.type === 'offer') {
      const status = item.metadata?.status ?? 'pending';
      const canRespond = !mine && status === 'pending' && !!item.metadata?.offerId;
      return (
        <View style={[styles.offerCard, mine ? styles.alignRight : styles.alignLeft]}>
          <Text style={styles.offerLabel}>{t('conversation.offer')}</Text>
          <Text style={styles.offerAmount}>{formatFCFA(item.metadata?.amount ?? '0')}</Text>
          <Text style={styles.offerStatus}>{t(`conversation.status_${status}`)}</Text>
          {canRespond ? (
            <View style={styles.offerActions}>
              <Pressable
                style={[styles.offerBtn, { backgroundColor: colors.primary }]}
                onPress={() => respondOffer.mutate({ offerId: item.metadata!.offerId!, action: 'accept' })}
              >
                <Text style={styles.offerBtnText}>{t('conversation.accept')}</Text>
              </Pressable>
              <Pressable
                style={[styles.offerBtn, { backgroundColor: colors.danger }]}
                onPress={() => respondOffer.mutate({ offerId: item.metadata!.offerId!, action: 'reject' })}
              >
                <Text style={styles.offerBtnText}>{t('conversation.reject')}</Text>
              </Pressable>
              <Pressable
                style={[styles.offerBtn, { backgroundColor: colors.secondary }]}
                onPress={() => {
                  setCounterFor(item.metadata!.offerId!);
                  setOfferOpen(true);
                }}
              >
                <Text style={styles.offerBtnText}>{t('conversation.counter')}</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      );
    }
    return (
      <View style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleOther]}>
        <Text style={[styles.bubbleText, mine && { color: colors.white }]}>{item.body}</Text>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={90}
    >
      <FlatList
        data={timeline}
        keyExtractor={(m) => m.id}
        renderItem={renderItem}
        inverted
        contentContainerStyle={styles.list}
      />

      {offerOpen ? (
        <View style={styles.offerInputRow}>
          <TextInput
            style={styles.offerInput}
            placeholder={t('conversation.offerAmount')}
            placeholderTextColor={colors.textSecondary}
            keyboardType="number-pad"
            value={offerAmount}
            onChangeText={setOfferAmount}
          />
          <Pressable style={styles.propose} onPress={onProposeOffer}>
            <Text style={styles.proposeText}>{t('conversation.propose')}</Text>
          </Pressable>
        </View>
      ) : null}

      <View style={styles.inputBar}>
        <Pressable onPress={() => setOfferOpen((v) => !v)} hitSlop={8} style={styles.offerToggle}>
          <Ionicons name="pricetag-outline" size={22} color={colors.secondary} />
        </Pressable>
        <TextInput
          style={styles.input}
          placeholder={t('conversation.placeholder')}
          placeholderTextColor={colors.textSecondary}
          value={text}
          onChangeText={setText}
          multiline
        />
        <Pressable onPress={onSend} hitSlop={8} style={styles.sendBtn}>
          <Ionicons name="send" size={20} color={colors.white} />
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.bgLight },
  list: { padding: spacing.lg, gap: spacing.sm },
  bubble: { maxWidth: '78%', borderRadius: radii.card, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  bubbleMine: { alignSelf: 'flex-end', backgroundColor: colors.primary, borderBottomRightRadius: 4 },
  bubbleOther: { alignSelf: 'flex-start', backgroundColor: colors.surface, borderBottomLeftRadius: 4 },
  bubbleText: { fontFamily: fonts.body, fontSize: fontSizes.md, color: colors.textPrimary },
  alignRight: { alignSelf: 'flex-end' },
  alignLeft: { alignSelf: 'flex-start' },
  offerCard: {
    maxWidth: '78%',
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.premium,
    borderRadius: radii.card,
    padding: spacing.md,
    gap: 2,
  },
  offerLabel: { fontFamily: fonts.bodyMedium, fontSize: fontSizes.xs, color: colors.textSecondary, textTransform: 'uppercase' },
  offerAmount: { fontFamily: fonts.price, fontSize: fontSizes.lg, color: colors.textPrimary },
  offerStatus: { fontFamily: fonts.body, fontSize: fontSizes.xs, color: colors.textSecondary },
  offerActions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
  offerBtn: { borderRadius: radii.button, paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  offerBtnText: { fontFamily: fonts.bodyMedium, fontSize: fontSizes.xs, color: colors.white },
  offerInputRow: { flexDirection: 'row', gap: spacing.sm, padding: spacing.md, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border },
  offerInput: { flex: 1, height: 44, borderWidth: 1.5, borderColor: colors.premium, borderRadius: radii.input, paddingHorizontal: spacing.md, fontFamily: fonts.price, color: colors.textPrimary },
  propose: { backgroundColor: colors.secondary, borderRadius: radii.button, paddingHorizontal: spacing.lg, alignItems: 'center', justifyContent: 'center' },
  proposeText: { fontFamily: fonts.bodyMedium, color: colors.white, fontSize: fontSizes.sm },
  inputBar: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm, padding: spacing.md, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border },
  offerToggle: { height: 44, justifyContent: 'center' },
  input: { flex: 1, maxHeight: 120, minHeight: 44, borderWidth: 1.5, borderColor: colors.border, borderRadius: radii.input, paddingHorizontal: spacing.md, paddingTop: spacing.sm, fontFamily: fonts.body, fontSize: fontSizes.md, color: colors.textPrimary },
  sendBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
});
