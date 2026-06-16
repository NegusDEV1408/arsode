import { create } from 'zustand';

export interface CartItem {
  listingId: string;
  title: string;
  price: string; // FCFA (chaîne)
  imageUrl: string | null;
  sellerId: string;
  sellerName: string | null;
  quantity: number;
}

interface CartState {
  items: CartItem[];
  add: (item: Omit<CartItem, 'quantity'>, quantity?: number) => void;
  remove: (listingId: string) => void;
  setQuantity: (listingId: string, quantity: number) => void;
  clear: () => void;
  count: () => number;
  subtotal: () => number;
}

export const useCart = create<CartState>((set, get) => ({
  items: [],

  add(item, quantity = 1) {
    set((state) => {
      const existing = state.items.find((i) => i.listingId === item.listingId);
      if (existing) {
        return {
          items: state.items.map((i) =>
            i.listingId === item.listingId ? { ...i, quantity: i.quantity + quantity } : i,
          ),
        };
      }
      return { items: [...state.items, { ...item, quantity }] };
    });
  },

  remove(listingId) {
    set((state) => ({ items: state.items.filter((i) => i.listingId !== listingId) }));
  },

  setQuantity(listingId, quantity) {
    if (quantity <= 0) return get().remove(listingId);
    set((state) => ({
      items: state.items.map((i) => (i.listingId === listingId ? { ...i, quantity } : i)),
    }));
  },

  clear() {
    set({ items: [] });
  },

  count() {
    return get().items.reduce((n, i) => n + i.quantity, 0);
  },

  subtotal() {
    return get().items.reduce((s, i) => s + Number(i.price) * i.quantity, 0);
  },
}));
