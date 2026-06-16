'use client';

import { useCallback, useEffect, useState } from 'react';
import { EmptyRow, Table } from '@/components/Table';
import { api } from '@/lib/api';
import { formatDate, formatFCFA } from '@/lib/format';

interface Dispute {
  id: string;
  orderNumber: string;
  total: string;
  subtotal: string;
  createdAt: string;
  buyer: string;
  seller: string;
}

export default function DisputesPage() {
  const [items, setItems] = useState<Dispute[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    api.get<Dispute[]>('/admin/disputes').then(setItems).catch(() => setItems([]));
  }, []);

  useEffect(load, [load]);

  async function resolve(id: string, resolution: 'refund_buyer' | 'release_seller') {
    setBusy(id);
    await api.post(`/admin/disputes/${id}/resolve`, { resolution }).catch(() => undefined);
    setItems((s) => s.filter((i) => i.id !== id));
    setBusy(null);
  }

  return (
    <div>
      <h1 className="mb-6 font-title text-2xl font-bold">Litiges</h1>
      <Table head={['Commande', 'Acheteur', 'Vendeur', 'Montant', 'Ouvert', '']}>
        {items.length === 0 ? (
          <EmptyRow span={6} label="Aucun litige en cours." />
        ) : (
          items.map((d) => (
            <tr key={d.id} className="border-b border-border last:border-0">
              <td className="px-4 py-3 font-mono text-xs">{d.orderNumber}</td>
              <td className="px-4 py-3 text-muted">{d.buyer}</td>
              <td className="px-4 py-3 text-muted">{d.seller}</td>
              <td className="px-4 py-3 font-mono">{formatFCFA(d.total)}</td>
              <td className="px-4 py-3 text-muted">{formatDate(d.createdAt)}</td>
              <td className="px-4 py-3">
                <div className="flex justify-end gap-2">
                  <button
                    disabled={busy === d.id}
                    onClick={() => resolve(d.id, 'refund_buyer')}
                    className="rounded-btn border border-danger px-3 py-1.5 text-xs font-bold text-danger disabled:opacity-50"
                  >
                    Rembourser
                  </button>
                  <button
                    disabled={busy === d.id}
                    onClick={() => resolve(d.id, 'release_seller')}
                    className="rounded-btn bg-primary px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50"
                  >
                    Payer le vendeur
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
