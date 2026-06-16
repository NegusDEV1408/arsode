'use client';

import { useCallback, useEffect, useState } from 'react';
import { EmptyRow, Table } from '@/components/Table';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/format';

interface Report {
  id: string;
  targetType: string;
  targetId: string;
  reason: string;
  details: string | null;
  createdAt: string;
  reporter: { id: string; profile: { displayName: string | null } | null };
}

export default function ReportsPage() {
  const [items, setItems] = useState<Report[]>([]);

  const load = useCallback(() => {
    api.get<Report[]>('/admin/reports').then(setItems).catch(() => setItems([]));
  }, []);

  useEffect(load, [load]);

  async function resolve(id: string, action: 'actioned' | 'dismissed') {
    await api.post(`/admin/reports/${id}/resolve`, { action }).catch(() => undefined);
    setItems((s) => s.filter((i) => i.id !== id));
  }

  return (
    <div>
      <h1 className="mb-6 font-title text-2xl font-bold">Signalements</h1>
      <Table head={['Cible', 'Motif', 'Détails', 'Signalé par', 'Date', '']}>
        {items.length === 0 ? (
          <EmptyRow span={6} label="Aucun signalement ouvert." />
        ) : (
          items.map((r) => (
            <tr key={r.id} className="border-b border-border last:border-0 align-top">
              <td className="px-4 py-3 font-medium">{r.targetType}</td>
              <td className="px-4 py-3 text-muted">{r.reason}</td>
              <td className="px-4 py-3 text-muted">{r.details ?? '—'}</td>
              <td className="px-4 py-3 text-muted">{r.reporter.profile?.displayName ?? '—'}</td>
              <td className="px-4 py-3 text-muted">{formatDate(r.createdAt)}</td>
              <td className="px-4 py-3">
                <div className="flex justify-end gap-2">
                  <button
                    onClick={() => resolve(r.id, 'actioned')}
                    className="rounded-btn bg-secondary px-3 py-1.5 text-xs font-bold text-white"
                  >
                    Sanctionner
                  </button>
                  <button
                    onClick={() => resolve(r.id, 'dismissed')}
                    className="rounded-btn border border-border px-3 py-1.5 text-xs font-bold text-muted"
                  >
                    Rejeter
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
