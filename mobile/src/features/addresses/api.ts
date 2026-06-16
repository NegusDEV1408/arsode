import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';

export interface Address {
  id: string;
  label: string;
  recipient: string;
  phone: string;
  city: string;
  district?: string | null;
  details?: string | null;
  isDefault: boolean;
  location?: { lat: number; lng: number } | null;
}

export interface CreateAddressInput {
  label?: string;
  recipient: string;
  phone: string;
  city: string;
  district?: string;
  details?: string;
  lat?: number;
  lng?: number;
  isDefault?: boolean;
}

export function useAddresses() {
  return useQuery({
    queryKey: ['addresses'],
    queryFn: () => api.get<Address[]>('/addresses'),
  });
}

export function useCreateAddress() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateAddressInput) => api.post<Address>('/addresses', input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['addresses'] }),
  });
}
