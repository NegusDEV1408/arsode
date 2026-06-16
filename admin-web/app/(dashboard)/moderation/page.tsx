'use client';

import { useCallback, useEffect, useState } from 'react';
import { EmptyRow, Table } from '@/components/Table';
import { api } from '@/lib/api';
import { formatDate, formatFCFA } from '@/lib/format';

interface PendingListing {
  id: string;
  title: string;
  price: string;
  city: string | null;
  createdAt: string;
  category: string;
  seller: string;
  imageUrl: string | null;
}

export default function ModerationPage() {
  const [items, setItems] = useState<PendingListing[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    api.get<PendingListing[]>('/admin/listings/pending').then(setItems).catch(() => setItems([]));
  }, []);

  useEffect(load, [load]);

  async function approve(id: string) {
    setBusy(id);
    await api.post(`/admin/listings/${id}/approve`).catch(() => undefined);
    setItems((s) => s.filter((i) => i.id !== id));
    setBusy(null);
  }

  async function reject(id: string) {
    const reason = window.prompt('Motif du refus :');
    if (!reason) return;
    setBusy(id);
    await api.post(`/admin/listings/${id}/reject`, { reason }).catch(() => undefined);
    setItems((s) => s.filter((i) => i.id !== id));
    setBusy(null);
  }

  return (
    <div>
      <h1 className="mb-6 font-title text-2xl font-bold">Modération des annonces</h1>
      <Table head={['Annonce', 'Catégorie', 'Vendeur', 'Prix', 'Soumise', '']}>
        {items.length === 0 ? (
          <EmptyRow span={6} label="Aucune annonce en attente." />
        ) : (
          items.map((l) => (
            <tr key={l.id} className="border-b border-border last:border-0">
              <td className="px-4 py-3">
                <div className="flex items-center gap-3">
                  {l.imageUrl ? (
                    <img src={l.imageUrl} alt="" className="h-10 w-10 rounded-md object-cover" />
                  ) : (
                    <div className="h-10 w-10 rounded-md bg-bg" />
                  )}
                  <span className="font-medium">{l.title}</span>
                </div>
              </td>
              <td className="px-4 py-3 text-muted">{l.category}</td>
              <td className="px-4 py-3 text-muted">{l.seller}</td>
              <td className="px-4 py-3 font-mono">{formatFCFA(l.price)}</td>
              <td className="px-4 py-3 text-muted">{formatDate(l.createdAt)}</td>
              <td className="px-4 py-3">
                <div className="flex justify-end gap-2">
                  <button
                    disabled={busy === l.id}
                    onClick={() => approve(l.id)}
                    className="rounded-btn bg-primary px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50"
                  >
                    Valider
                  </button>
                  <button
                    disabled={busy === l.id}
                    onClick={() => reject(l.id)}
                    className="rounded-btn border border-danger px-3 py-1.5 text-xs font-bold text-danger disabled:opacity-50"
                  >
                    Refuser
                  </button>
                </div>
              </td>
            </tr>
          ))
        )}
      </Table>
    </div>
  );
}
