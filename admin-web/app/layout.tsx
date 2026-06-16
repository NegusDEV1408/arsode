import type { Metadata } from 'next';
import { DM_Sans, Plus_Jakarta_Sans, Sora } from 'next/font/google';
import './globals.css';

const title = Plus_Jakarta_Sans({ subsets: ['latin'], weight: ['700', '800'], variable: '--font-title' });
const body = DM_Sans({ subsets: ['latin'], weight: ['400', '500'], variable: '--font-body' });
const price = Sora({ subsets: ['latin'], weight: ['700'], variable: '--font-price' });

export const metadata: Metadata = {
  title: 'ARSODE Admin',
  description: 'Back-office ARSODE — modération & pilotage',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" className={`${title.variable} ${body.variable} ${price.variable}`}>
      <body>{children}</body>
    </html>
  );
}
