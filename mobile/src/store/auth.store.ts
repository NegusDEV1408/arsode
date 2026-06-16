import { create } from 'zustand';
import { api } from '@/lib/api';
import { tokenStorage } from '@/lib/tokenStorage';

export interface AuthUser {
  id: string;
  phone: string | null;
  email: string | null;
  accountType: string;
  profile?: { displayName: string; avatarUrl?: string | null };
}

interface AuthResponse {
  user: AuthUser;
  accessToken: string;
  refreshToken: string;
}

export interface RegisterPayload {
  displayName: string;
  phone: string;
  email?: string;
  password: string;
  accountType: 'buyer' | 'individual_seller' | 'pro_shop';
}

interface AuthState {
  status: 'loading' | 'authenticated' | 'guest';
  user: AuthUser | null;
  /** Session obtenue à l'inscription, en attente de vérification OTP. */
  pending: AuthResponse | null;

  hydrate: () => Promise<void>;
  login: (identifier: { email?: string; phone?: string }, password: string) => Promise<void>;
  register: (payload: RegisterPayload) => Promise<void>;
  requestOtp: (phone: string) => Promise<void>;
  verifyOtp: (phone: string, code: string) => Promise<void>;
  logout: () => Promise<void>;
}

export const useAuth = create<AuthState>((set, get) => ({
  status: 'loading',
  user: null,
  pending: null,

  async hydrate() {
    const access = await tokenStorage.getAccess();
    if (!access) return set({ status: 'guest', user: null });
    try {
      const me = await api.get<AuthUser>('/auth/me');
      set({ status: 'authenticated', user: me });
    } catch {
      await tokenStorage.clear();
      set({ status: 'guest', user: null });
    }
  },

  async login(identifier, password) {
    const res = await api.post<AuthResponse>('/auth/login', { ...identifier, password }, { auth: false });
    await tokenStorage.set(res.accessToken, res.refreshToken);
    set({ status: 'authenticated', user: res.user, pending: null });
  },

  /** Crée le compte ; la session reste « en attente » jusqu'à la vérification du numéro. */
  async register(payload) {
    const res = await api.post<AuthResponse>('/auth/register', payload, { auth: false });
    set({ pending: res });
  },

  requestOtp(phone) {
    return api
      .post('/auth/otp/request', { phone, purpose: 'phone_verification' }, { auth: false })
      .then(() => undefined);
  },

  /** Vérifie l'OTP puis active la session en attente. */
  async verifyOtp(phone, code) {
    await api.post('/auth/otp/verify', { phone, code, purpose: 'phone_verification' }, { auth: false });
    const pending = get().pending;
    if (pending) {
      await tokenStorage.set(pending.accessToken, pending.refreshToken);
      set({ status: 'authenticated', user: pending.user, pending: null });
    }
  },

  async logout() {
    const refreshToken = await tokenStorage.getRefresh();
    if (refreshToken) await api.post('/auth/logout', { refreshToken }).catch(() => undefined);
    await tokenStorage.clear();
    set({ status: 'guest', user: null, pending: null });
  },
}));
