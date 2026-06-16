import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';

export interface Message {
  id: string;
  conversationId: string;
  senderId: string;
  type: 'text' | 'image' | 'audio' | 'location' | 'offer' | 'system';
  body: string | null;
  attachmentUrl: string | null;
  metadata: { offerId?: string; amount?: string; status?: string } | null;
  createdAt: string;
}

export interface ConversationSummary {
  id: string;
  listing: { id: string; title: string } | null;
  otherParty: { id: string; displayName: string | null; avatarUrl: string | null };
  lastMessage: { type: string; preview: string | null; createdAt: string; fromMe: boolean } | null;
  lastMessageAt: string | null;
}

export function useConversations() {
  return useQuery({
    queryKey: ['conversations'],
    queryFn: () => api.get<ConversationSummary[]>('/conversations'),
  });
}

export function useMessages(conversationId: string) {
  return useQuery({
    queryKey: ['messages', conversationId],
    queryFn: () => api.get<{ items: Message[]; hasMore: boolean }>(`/conversations/${conversationId}/messages`),
    enabled: !!conversationId,
  });
}

export function useSendMessage(conversationId: string) {
  return useMutation({
    mutationFn: (body: string) =>
      api.post<Message>(`/conversations/${conversationId}/messages`, { type: 'text', body }),
  });
}

export function useCreateConversation() {
  return useMutation({
    mutationFn: (input: { listingId?: string; sellerId?: string }) =>
      api.post<{ id: string }>('/conversations', input),
  });
}

export function useMakeOffer(conversationId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (amount: number) => api.post(`/conversations/${conversationId}/offers`, { amount }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['messages', conversationId] }),
  });
}

export function useRespondOffer(conversationId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { offerId: string; action: 'accept' | 'reject' | 'counter'; counterAmount?: number }) =>
      api.post(`/offers/${input.offerId}/respond`, { action: input.action, counterAmount: input.counterAmount }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['messages', conversationId] }),
  });
}
