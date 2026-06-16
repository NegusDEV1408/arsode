const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:3000/api/v1';

const ACCESS = 'arsode.admin.access';
const REFRESH = 'arsode.admin.refresh';

export const tokens = {
  access: () => (typeof window === 'undefined' ? null : localStorage.getItem(ACCESS)),
  refresh: () => (typeof window === 'undefined' ? null : localStorage.getItem(REFRESH)),
  set(access: string, refresh: string) {
    localStorage.setItem(ACCESS, access);
    localStorage.setItem(REFRESH, refresh);
  },
  clear() {
    localStorage.removeItem(ACCESS);
    localStorage.removeItem(REFRESH);
  },
};

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function tryRefresh(): Promise<boolean> {
  const refresh = tokens.refresh();
  if (!refresh) return false;
  const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken: refresh }),
  });
  if (!res.ok) return false;
  const data = await res.json();
  tokens.set(data.accessToken, data.refreshToken);
  return true;
}

async function request<T>(path: string, opts: RequestInit & { auth?: boolean } = {}, retry = true): Promise<T> {
  const { auth = true, headers, ...rest } = opts;
  const access = auth ? tokens.access() : null;
  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...rest,
    headers: {
      'Content-Type': 'application/json',
      ...(access ? { Authorization: `Bearer ${access}` } : {}),
      ...headers,
    },
  });
  if (res.status === 401 && auth && retry && (await tryRefresh())) {
    return request<T>(path, opts, false);
  }
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    const msg = (data && (data.message as string | string[])) || `Erreur ${res.status}`;
    throw new ApiError(res.status, Array.isArray(msg) ? msg[0] : msg);
  }
  return data as T;
}

export const api = {
  get: <T,>(path: string) => request<T>(path, { method: 'GET' }),
  post: <T,>(path: string, body?: unknown, auth = true) =>
    request<T>(path, { method: 'POST', body: body ? JSON.stringify(body) : undefined, auth }),
  async login(identifier: { email?: string; phone?: string }, password: string) {
    const data = await request<{ accessToken: string; refreshToken: string; user: { staffRole: string | null } }>(
      '/auth/login',
      { method: 'POST', body: JSON.stringify({ ...identifier, password }), auth: false },
      false,
    );
    tokens.set(data.accessToken, data.refreshToken);
    return data;
  },
};
