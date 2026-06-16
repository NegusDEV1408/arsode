'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ApiError, api } from '@/lib/api';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit() {
    setError(null);
    setLoading(true);
    try {
      await api.login({ email: email.trim() }, password);
      // Vérifie l'accès back-office avant d'entrer.
      await api.get('/admin/stats');
      router.push('/');
    } catch (e) {
      setError(e instanceof ApiError && e.status === 403 ? 'Accès réservé au back-office.' : 'Identifiants incorrects');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm rounded-card bg-white p-8 shadow-sm">
        <h1 className="font-title text-3xl font-extrabold text-primary">ARSODE</h1>
        <p className="mb-6 text-sm text-muted">Back-office</p>

        <label className="mb-1 block text-sm font-medium text-muted">E-mail</label>
        <input
          className="mb-4 h-12 w-full rounded-btn border border-border px-4 outline-none focus:border-primary"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="username"
        />
        <label className="mb-1 block text-sm font-medium text-muted">Mot de passe</label>
        <input
          type="password"
          className="mb-2 h-12 w-full rounded-btn border border-border px-4 outline-none focus:border-primary"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && onSubmit()}
          autoComplete="current-password"
        />
        {error && <p className="mb-2 text-sm text-danger">{error}</p>}
        <button
          onClick={onSubmit}
          disabled={loading}
          className="mt-3 h-12 w-full rounded-btn bg-primary font-title font-bold text-white disabled:opacity-60"
        >
          {loading ? '…' : 'Se connecter'}
        </button>
      </div>
    </main>
  );
}
