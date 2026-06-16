'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { tokens } from '@/lib/api';

const LINKS = [
  { href: '/', label: 'Tableau de bord' },
  { href: '/moderation', label: 'Modération' },
  { href: '/reports', label: 'Signalements' },
  { href: '/disputes', label: 'Litiges' },
  { href: '/users', label: 'Utilisateurs' },
];

export function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();

  function logout() {
    tokens.clear();
    router.push('/login');
  }

  return (
    <aside className="flex w-60 flex-col border-r border-border bg-white p-5">
      <div className="mb-8">
        <p className="font-title text-2xl font-extrabold text-primary">ARSODE</p>
        <p className="text-xs text-muted">Back-office</p>
      </div>
      <nav className="flex flex-1 flex-col gap-1">
        {LINKS.map((l) => {
          const active = pathname === l.href;
          return (
            <Link
              key={l.href}
              href={l.href}
              className={`rounded-btn px-4 py-2.5 text-sm font-medium ${
                active ? 'bg-primary text-white' : 'text-ink hover:bg-bg'
              }`}
            >
              {l.label}
            </Link>
          );
        })}
      </nav>
      <button onClick={logout} className="mt-4 rounded-btn px-4 py-2.5 text-left text-sm text-muted hover:bg-bg">
        Se déconnecter
      </button>
    </aside>
  );
}
