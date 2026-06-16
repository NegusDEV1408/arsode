'use client';

import { useEffect, useState } from 'react';
import { StatCard } from '@/components/StatCard';
import { api } from '@/lib/api';
import { formatFCFA } from '@/lib/format';

interface Stats {
  users: number;
  activeListings: number;
  orders: number;
  gmv: string;
  revenue: string;
  pendingModeration: number;
  openReports: number;
  openDisputes: number;
}

export default function DashboardPage() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.get<Stats>('/admin/stats').then(setStats).catch(() => setError('Chargement impossible'));
  }, []);

  if (error) return <p className="text-danger">{error}</p>;
  if (!stats) return <p className="text-muted">Chargement…</p>;

  return (
    <div>
      <h1 className="mb-6 font-title text-2xl font-bold">Tableau de bord</h1>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Utilisateurs" value={stats.users.toLocaleString('fr-FR')} />
        <StatCard label="Annonces actives" value={stats.activeListings.toLocaleString('fr-FR')} />
        <StatCard label="Commandes" value={stats.orders.toLocaleString('fr-FR')} />
        <StatCard label="Volume d'affaires" value={formatFCFA(stats.gmv)} accent="#00A86B" />
        <StatCard label="Revenus (commissions)" value={formatFCFA(stats.revenue)} accent="#1A56DB" />
        <StatCard label="À modérer" value={String(stats.pendingModeration)} accent="#F4B942" />
        <StatCard label="Signalements ouverts" value={String(stats.openReports)} accent="#FF6B35" />
        <StatCard label="Litiges en cours" value={String(stats.openDisputes)} accent="#EF4444" />
      </div>
    </div>
  );
}
