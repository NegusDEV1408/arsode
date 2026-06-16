'use client';

import { useCallback, useEffect, useState } from 'react';
import { EmptyRow, Table } from '@/components/Table';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/format';

interface User {
  id: string;
  email: string | null;
  phone: string | null;
  accountType: string;
  status: string;
  kycStatus: string;
  createdAt: string;
  displayName: string | null;
}

const STATUS_COLOR: Record<string, string> = {
  active: 'text-primary',
  suspended: 'text-secondary',
  banned: 'text-danger',
  pending: 'text-muted',
};

export default function UsersPage() {
  const [items, setItems] = useState<User[]>([]);
  const [q, setQ] = useState('');

  const load = useCallback((search: string) => {
    const qs = search ? `?q=${encodeURIComponent(search)}` : '';
    api.get<User[]>(`/admin/users${qs}`).then(setItems).catch(() => setItems([]));
  }, []);

  useEffect(() => load(''), [load]);

  async function setStatus(id: string, status: 'suspended' | 'active' | 'banned') {
    await api.post(`/admin/users/${id}/status`, { status }).catch(() => undefined);
    setItems((s) => s.map((u) => (u.id === id ? { ...u, status } : u)));
  }

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <h1 className="font-title text-2xl font-bold">Utilisateurs</h1>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && load(q)}
          placeholder="Rechercher (nom, e-mail, téléphone)"
          className="h-10 w-72 rounded-btn border border-border px-3 text-sm outline-none focus:border-primary"
        />
      </div>
      <Table head={['Nom', 'Contact', 'Type', 'KYC', 'Statut', 'Inscrit', '']}>
        {items.length === 0 ? (
          <EmptyRow span={7} label="Aucun utilisateur." />
        ) : (
          items.map((u) => (
            <tr key={u.id} className="border-b border-border last:border-0">
              <td className="px-4 py-3 font-medium">{u.displayName ?? '—'}</td>
              <td className="px-4 py-3 text-muted">{u.phone ?? u.email ?? '—'}</td>
              <td className="px-4 py-3 text-muted">{u.accountType}</td>
              <td className="px-4 py-3 text-muted">{u.kycStatus}</td>
              <td className={`px-4 py-3 font-medium ${STATUS_COLOR[u.status] ?? 'text-muted'}`}>{u.status}</td>
              <td className="px-4 py-3 text-muted">{formatDate(u.createdAt)}</td>
              <td className="px-4 py-3">
                <div className="flex justify-end gap-2">
                  {u.status === 'active' ? (
                    <button
                      onClick={() => setStatus(u.id, 'suspended')}
                      className="rounded-btn border border-secondary px-3 py-1.5 text-xs font-bold text-secondary"
                    >
                      Suspendre
                    </button>
                  ) : (
                    <button
                      onClick={() => setStatus(u.id, 'active')}
                      className="rounded-btn bg-primary px-3 py-1.5 text-xs font-bold text-white"
                    >
                      Réactiver
                    </button>
                  )}
                </div>
              </td>
            </tr>
          ))
        )}
      </Table>
    </div>
  );
}
