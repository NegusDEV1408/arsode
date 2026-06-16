import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { ProductCardData } from '@/components/ARProductCard';

export interface SearchResult {
  items: ProductCardData[];
  page: number;
  total: number;
  hasMore: boolean;
}

export interface ListingDetail {
  id: string;
  title: string;
  description: string | null;
  price: string;
  condition: string;
  city: string | null;
  images: { url: string }[];
  seller: { id: string; displayName: string | null; verified: boolean };
}

export interface CategoryNode {
  id: string;
  name: string;
  slug: string;
  children?: CategoryNode[];
}

export interface CreateListingInput {
  title: string;
  description?: string;
  categoryId: string;
  price: number;
  condition: 'new' | 'like_new' | 'good' | 'acceptable';
  city?: string;
  allowsDelivery: boolean;
  allowsPickup: boolean;
  images?: { url: string }[];
  publish?: boolean;
}

export function useSearch(params: { q?: string; lat?: number; lng?: number } = {}) {
  const query = new URLSearchParams();
  if (params.q) query.set('q', params.q);
  if (params.lat != null) query.set('lat', String(params.lat));
  if (params.lng != null) query.set('lng', String(params.lng));
  const qs = query.toString();

  return useQuery({
    queryKey: ['search', params],
    queryFn: () => api.get<SearchResult>(`/listings/search${qs ? `?${qs}` : ''}`, { auth: false }),
  });
}

export function useListing(id: string) {
  return useQuery({
    queryKey: ['listing', id],
    queryFn: () => api.get<ListingDetail>(`/listings/${id}`, { auth: false }),
    enabled: !!id,
  });
}

export function useCategories() {
  return useQuery({
    queryKey: ['categories'],
    queryFn: () => api.get<CategoryNode[]>('/categories', { auth: false }),
    staleTime: 1000 * 60 * 60,
  });
}

export function useCreateListing() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateListingInput) => api.post<ListingDetail>('/listings', input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['search'] }),
  });
}
