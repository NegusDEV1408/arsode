import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        primary: '#00A86B',
        secondary: '#FF6B35',
        trust: '#1A56DB',
        premium: '#F4B942',
        danger: '#EF4444',
        ink: '#0F172A',
        muted: '#64748B',
        bg: '#F8FAFC',
        border: '#E2E8F0',
      },
      fontFamily: {
        title: ['var(--font-title)', 'sans-serif'],
        body: ['var(--font-body)', 'sans-serif'],
        mono: ['var(--font-price)', 'sans-serif'],
      },
      borderRadius: { card: '16px', btn: '12px' },
    },
  },
  plugins: [],
};
export default config;
